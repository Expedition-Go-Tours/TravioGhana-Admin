import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Check,
  Clock,
  ExternalLink,
  ImageOff,
  Inbox,
  Maximize2,
  RefreshCw,
  Store,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { SafeImage } from "@/components/shared/SafeImage";
import { SectionError } from "@/components/shared/SectionError";
import { usePermission } from "@/hooks/usePermission";
import { cn, formatDateTime, timeAgo } from "@/lib/utils";
import {
  getRestaurantVenueAdminErrorMessage,
  getRestaurantVenueAdminErrorStatus,
  listPendingRestaurantPhotos,
  moderateRestaurantPhoto,
  RESTAURANT_PENDING_PHOTOS_QUERY_KEY,
} from "@/services/restaurantVenueAdminService";
import type {
  RestaurantPhotoAction,
  RestaurantVenuePhoto,
} from "@/services/restaurantVenueAdminService";
import { ModerationDialog } from "./ModerationDialog";

interface Decision {
  photo: RestaurantVenuePhoto;
  action: RestaurantPhotoAction;
}

/** The URL the listing links to, so a moderator can open the public page. */
function venueHref(photo: RestaurantVenuePhoto): string | null {
  if (!photo.venueSlug) return null;
  return `/restaurants/${photo.venueSlug}`;
}

function PhotoSkeleton() {
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-surface-base">
      <Skeleton className="aspect-[4/3] w-full" />
      <div className="space-y-2 p-3">
        <Skeleton className="h-3 w-2/3" />
        <Skeleton className="h-3 w-1/3" />
      </div>
    </div>
  );
}

function PhotoCard({
  photo,
  highlighted,
  canDecide,
  busy,
  onOpen,
  onDecide,
}: {
  photo: RestaurantVenuePhoto;
  highlighted: boolean;
  canDecide: boolean;
  busy: boolean;
  onOpen: () => void;
  onDecide: (action: RestaurantPhotoAction) => void;
}) {
  return (
    <article
      id={`restaurant-photo-${photo.id}`}
      aria-label={`Photo for ${photo.venueName || "restaurant"}`}
      className={cn(
        "group overflow-hidden rounded-xl border bg-surface-base",
        highlighted
          ? "border-primary ring-2 ring-primary/30 shadow-[0_0_0_4px_rgba(59,130,246,0.08)]"
          : "border-border",
      )}
    >
      <button
        type="button"
        onClick={onOpen}
        className="relative block aspect-[4/3] w-full bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        aria-label={`View photo for ${photo.venueName || "restaurant"} full size`}
      >
        <SafeImage
          src={photo.url}
          alt={photo.caption || `Photo for ${photo.venueName || "restaurant"}`}
          className="h-full w-full object-cover"
          fallback={
            <span className="flex h-full w-full items-center justify-center text-text-tertiary">
              <ImageOff className="h-6 w-6" />
            </span>
          }
        />
        <span className="absolute inset-0 flex items-center justify-center bg-black/0 text-white opacity-0 transition-opacity group-hover:bg-black/30 group-hover:opacity-100">
          <Maximize2 className="h-5 w-5" />
        </span>
        <span className="absolute left-2 top-2">
          <span className="inline-flex items-center rounded-full border border-status-pending/30 bg-status-pending/10 px-2 py-0.5 text-[10px] font-semibold text-status-pending-text">
            PENDING
          </span>
        </span>
      </button>

      <div className="space-y-2 p-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 truncate text-xs font-semibold text-text-primary">
              <Store className="h-3.5 w-3.5 shrink-0 text-text-tertiary" />
              {photo.venueName || "Unknown venue"}
            </p>
            {photo.venueSlug && (
              <p className="mt-0.5 truncate text-[11px] text-text-tertiary">{photo.venueSlug}</p>
            )}
          </div>
          {venueHref(photo) && (
            <a
              href={venueHref(photo)!}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-primary hover:underline"
            >
              <ExternalLink className="h-3 w-3" />
              View
            </a>
          )}
        </div>

        {photo.caption && (
          <p className="line-clamp-2 text-[11px] leading-4 text-text-secondary">{photo.caption}</p>
        )}

        <p
          className="inline-flex items-center gap-1 text-[11px] text-text-tertiary"
          title={formatDateTime(photo.createdAt)}
        >
          <Clock className="h-3 w-3" />
          {timeAgo(photo.createdAt)} · {photo.source.toLowerCase()}
        </p>

        {canDecide && (
          <div className="flex items-center gap-2 pt-1">
            <Button
              variant="outline"
              size="sm"
              className="flex-1 gap-1.5"
              disabled={busy}
              onClick={() => onDecide("reject")}
            >
              <X className="h-3.5 w-3.5" />
              Reject
            </Button>
            <Button
              size="sm"
              className="flex-1 gap-1.5"
              disabled={busy}
              onClick={() => onDecide("publish")}
            >
              <Check className="h-3.5 w-3.5" />
              Publish
            </Button>
          </div>
        )}
      </div>
    </article>
  );
}

export function PhotosTab() {
  const queryClient = useQueryClient();
  const { can } = usePermission();
  const canDecide = can("reviews.moderate");

  const [searchParams] = useSearchParams();
  const photoIdFromUrl = searchParams.get("photoId");
  const deepLinkHandled = useRef<string | null>(null);

  const [preview, setPreview] = useState<RestaurantVenuePhoto | null>(null);
  const [decision, setDecision] = useState<Decision | null>(null);

  const photosQuery = useQuery({
    queryKey: RESTAURANT_PENDING_PHOTOS_QUERY_KEY,
    queryFn: ({ signal }) => listPendingRestaurantPhotos({ signal }),
    refetchOnWindowFocus: false,
  });

  const photos = useMemo(() => photosQuery.data?.photos ?? [], [photosQuery.data]);
  const truncated = photos.length >= 100;

  useEffect(() => {
    if (!photoIdFromUrl || deepLinkHandled.current === photoIdFromUrl) return;
    if (!photos.some((photo) => photo.id === photoIdFromUrl)) return;
    deepLinkHandled.current = photoIdFromUrl;
    const element = document.getElementById(`restaurant-photo-${photoIdFromUrl}`);
    if (typeof element?.scrollIntoView === "function") {
      element.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [photoIdFromUrl, photos]);

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ["admin", "restaurant-photos"] });

  const decisionMutation = useMutation({
    mutationFn: moderateRestaurantPhoto,
    onSuccess: (_photo, variables) => {
      toast.success(
        variables.action === "publish"
          ? "Photo published. It is live on the restaurant page."
          : "Photo rejected. The owner can see the reason in their dashboard.",
      );
      void refresh();
      setDecision(null);
      setPreview(null);
    },
    onError: (error, variables) => {
      toast.error(
        getRestaurantVenueAdminErrorMessage(
          error,
          variables.action === "publish" ? "Failed to publish photo" : "Failed to reject photo",
        ),
      );
      if (getRestaurantVenueAdminErrorStatus(error) === 409) void refresh();
      setDecision(null);
    },
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={photos.length > 0 ? "warning" : "secondary"} className="gap-1.5">
            <Clock className="h-3 w-3" />
            {photosQuery.isLoading ? "—" : `${photos.length}${truncated ? "+" : ""}`} waiting
          </Badge>
          <p className="text-xs text-text-tertiary">
            Owner uploads stay private until a moderator publishes them.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="gap-1.5"
          onClick={() => void photosQuery.refetch()}
          disabled={photosQuery.isFetching}
        >
          <RefreshCw className={cn("h-3.5 w-3.5", photosQuery.isFetching && "animate-spin")} />
          Refresh
        </Button>
      </div>

      {!canDecide && (
        <p className="rounded-lg border border-border bg-surface-muted px-3 py-2 text-xs text-text-secondary">
          You can inspect uploaded photos but cannot publish or reject them.
        </p>
      )}

      {truncated && (
        <p className="rounded-lg border border-border bg-surface-muted px-3 py-2 text-[11px] text-text-secondary">
          Showing the 100 oldest uploads. Publish or reject these to reveal the rest of the queue.
        </p>
      )}

      {photosQuery.isLoading ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, index) => (
            <PhotoSkeleton key={index} />
          ))}
        </div>
      ) : photosQuery.isError ? (
        <div className="rounded-xl border border-border bg-surface-base">
          <SectionError
            message="Failed to load pending restaurant photos"
            onRetry={() => void photosQuery.refetch()}
          />
        </div>
      ) : photos.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-border bg-surface-base py-16 text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-surface-muted">
            <Inbox className="h-6 w-6 text-text-tertiary" />
          </div>
          <p className="text-sm font-medium text-text-primary">No photos waiting</p>
          <p className="mt-1 text-xs text-text-tertiary">
            New owner uploads will appear here for review.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {photos.map((photo) => (
            <PhotoCard
              key={photo.id}
              photo={photo}
              highlighted={photo.id === photoIdFromUrl}
              canDecide={canDecide}
              busy={decisionMutation.isPending}
              onOpen={() => setPreview(photo)}
              onDecide={(action) => setDecision({ photo, action })}
            />
          ))}
        </div>
      )}

      <Dialog
        open={Boolean(preview)}
        onOpenChange={(open) => { if (!open) setPreview(null); }}
      >
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle className="truncate">
              {preview?.venueName || "Restaurant photo"}
            </DialogTitle>
            <DialogDescription>
              {preview?.caption || "No caption provided."}
            </DialogDescription>
          </DialogHeader>

          <div className="overflow-hidden rounded-lg border border-border bg-surface-muted">
            {preview && (
              <SafeImage
                src={preview.url}
                alt={preview.caption || `Photo for ${preview.venueName || "restaurant"}`}
                className="max-h-[70vh] w-full object-contain"
                fallback={
                  <span className="flex h-64 items-center justify-center text-text-tertiary">
                    <ImageOff className="h-8 w-8" />
                  </span>
                }
              />
            )}
          </div>

          {canDecide && preview && (
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button
                variant="outline"
                className="gap-1.5"
                disabled={decisionMutation.isPending}
                onClick={() => setDecision({ photo: preview, action: "reject" })}
              >
                <X className="h-4 w-4" />
                Reject
              </Button>
              <Button
                className="gap-1.5"
                disabled={decisionMutation.isPending}
                onClick={() => setDecision({ photo: preview, action: "publish" })}
              >
                <Check className="h-4 w-4" />
                Publish photo
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <ModerationDialog
        open={Boolean(decision)}
        title={decision?.action === "publish" ? "Publish photo" : "Reject photo"}
        description={
          decision?.action === "publish"
            ? `This photo will appear on ${decision?.photo.venueName || "the restaurant"} immediately.`
            : `This photo stays hidden and ${decision?.photo.venueName || "the owner"} will see your reason.`
        }
        confirmLabel={decision?.action === "publish" ? "Publish photo" : "Reject photo"}
        confirmVariant={decision?.action === "reject" ? "destructive" : "default"}
        noteLabel={decision?.action === "reject" ? "Reason for the owner" : "Admin note (optional)"}
        notePlaceholder={
          decision?.action === "reject"
            ? "e.g. Blurry, duplicate, or not this venue."
            : "Record why this decision was made."
        }
        noteRequired={decision?.action === "reject"}
        loading={decisionMutation.isPending}
        onClose={() => setDecision(null)}
        onConfirm={(note) => {
          if (!decision) return;
          decisionMutation.mutate({
            photoId: decision.photo.id,
            action: decision.action,
            reason: note,
          });
        }}
      />
    </div>
  );
}
