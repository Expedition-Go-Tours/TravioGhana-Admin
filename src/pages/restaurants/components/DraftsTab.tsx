import { useMemo, useState } from "react";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Building2, Check, Clock, ExternalLink, Loader2, MapPin, RefreshCw, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { SectionError } from "@/components/shared/SectionError";
import { usePermission } from "@/hooks/usePermission";
import { cn, timeAgo } from "@/lib/utils";
import {
  getRestaurantClaimErrorMessage,
  getRestaurantClaimErrorStatus,
} from "@/services/restaurantClaimService";
import {
  listAdminRestaurantVenues,
  publishRestaurantVenue,
  RESTAURANT_DRAFTS_QUERY_KEY,
  type AdminRestaurantVenue,
  type RestaurantVenuePublishAction,
} from "@/services/restaurantVenueAdminService";
import { ModerationDialog } from "./ModerationDialog";

const PAGE_LIMIT = 20;

interface Decision {
  venue: AdminRestaurantVenue;
  action: RestaurantVenuePublishAction;
}

function statusBadge(status: string) {
  if (status === "ACTIVE") return "bg-status-active-bg text-status-active-text";
  if (status === "DRAFT") return "bg-status-pending-bg text-status-pending-text";
  if (status === "PAUSED") return "bg-surface-muted text-text-secondary";
  return "bg-status-rejected-bg text-status-rejected-text";
}

export function DraftsTab() {
  const queryClient = useQueryClient();
  const { can } = usePermission();
  const canModerate = can("reviews.moderate");
  const [decision, setDecision] = useState<Decision | null>(null);

  const query = useInfiniteQuery({
    queryKey: [...RESTAURANT_DRAFTS_QUERY_KEY, { status: "DRAFT", limit: PAGE_LIMIT }],
    queryFn: ({ pageParam, signal }) =>
      listAdminRestaurantVenues({
        status: "DRAFT",
        limit: PAGE_LIMIT,
        cursor: pageParam,
        signal,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) =>
      lastPage.pagination.hasMore ? (lastPage.pagination.nextCursor ?? undefined) : undefined,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  const venues = useMemo(() => query.data?.pages.flatMap((p) => p.venues) ?? [], [query.data]);

  const publishMutation = useMutation({
    mutationFn: (input: { venue: AdminRestaurantVenue; action: RestaurantVenuePublishAction; note?: string }) =>
      publishRestaurantVenue({ venueId: input.venue.id, action: input.action, note: input.note }),
    onSuccess: (_data, variables) => {
      toast.success(
        variables.action === "publish"
          ? `${variables.venue.name} is now live.`
          : variables.action === "reject"
            ? `${variables.venue.name} was rejected.`
            : `${variables.venue.name} was updated.`,
      );
      setDecision(null);
      void queryClient.invalidateQueries({ queryKey: RESTAURANT_DRAFTS_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: ["admin", "restaurant-claims"] });
    },
    onError: (error, variables) => {
      const status = getRestaurantClaimErrorStatus(error);
      if (status === 404 || status === 409) {
        toast.error(getRestaurantClaimErrorMessage(error, "This listing could not be updated."));
        setDecision(null);
        void queryClient.invalidateQueries({ queryKey: RESTAURANT_DRAFTS_QUERY_KEY });
        return;
      }
      toast.error(getRestaurantClaimErrorMessage(error, `Could not ${variables.action} this listing.`));
    },
  });

  if (query.isPending) {
    return (
      <div className="space-y-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-28 w-full rounded-xl" />
        ))}
      </div>
    );
  }

  if (query.isError) {
    return (
      <div className="rounded-xl border border-border bg-surface-base">
        <SectionError
          message={getRestaurantClaimErrorMessage(query.error, "Couldn't load draft listings.")}
          onRetry={() => void query.refetch()}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[13px] text-text-secondary">
          Owner-submitted restaurants waiting for verification. Publishing makes the listing live and approves the owner.
        </p>
        <Button variant="ghost" size="sm" onClick={() => void query.refetch()} disabled={query.isFetching}>
          <RefreshCw className={cn("mr-1.5 h-3.5 w-3.5", query.isFetching && "animate-spin")} />
          Refresh
        </Button>
      </div>

      {venues.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-surface-base px-6 py-14 text-center">
          <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-surface-muted text-text-tertiary">
            <Building2 className="h-5 w-5" />
          </span>
          <p className="text-[14px] font-medium text-text-primary">No draft listings</p>
          <p className="mt-1 max-w-sm text-[13px] text-text-secondary">
            When a restaurant owner submits a new listing, it will appear here for review.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {venues.map((venue) => {
            const owner = venue.owners[0];
            const claim = venue.pendingClaim;
            return (
              <article key={venue.id} className="rounded-xl border border-border bg-surface-base p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-[14px] font-semibold text-text-primary">{venue.name}</h3>
                      <Badge className={cn("border-0 text-[10px]", statusBadge(venue.status))}>{venue.status}</Badge>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-text-secondary">
                      <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{[venue.city, venue.region].filter(Boolean).join(", ") || "No location"}</span>
                      <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" />Submitted {timeAgo(venue.createdAt)}</span>
                    </div>
                    {(venue.cuisines?.length ?? 0) > 0 && (
                      <p className="text-[12px] text-text-tertiary">{venue.cuisines.slice(0, 5).join(" · ")}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {venue.slug && (
                      <a
                        href={`/restaurants/${venue.slug}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[12px] font-medium text-text-secondary hover:text-text-primary"
                        title="Public page (will 404 until published)"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Slug
                      </a>
                    )}
                  </div>
                </div>

                <div className="mt-3 grid gap-3 border-t border-border pt-3 text-[12px] text-text-secondary md:grid-cols-2">
                  <div>
                    <p className="font-medium text-text-primary">Owner</p>
                    <p>{owner?.name || claim?.businessName || "—"}{claim?.role ? ` · ${claim.role}` : ""}</p>
                    <p>{owner?.email || claim?.contactEmail || "—"}{claim?.phone ? ` · ${claim.phone}` : ""}</p>
                  </div>
                  <div>
                    <p className="font-medium text-text-primary">Verification</p>
                    <p className="whitespace-pre-wrap">{claim?.message || "No message provided."}</p>
                    {claim?.evidenceUrl && (
                      <a href={claim.evidenceUrl} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 font-medium text-primary hover:underline">
                        Evidence link <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    disabled={!canModerate || publishMutation.isPending}
                    onClick={() => setDecision({ venue, action: "publish" })}
                  >
                    <Check className="mr-1.5 h-3.5 w-3.5" /> Verify & publish
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!canModerate || publishMutation.isPending}
                    onClick={() => setDecision({ venue, action: "reject" })}
                  >
                    <X className="mr-1.5 h-3.5 w-3.5" /> Reject
                  </Button>
                  {!canModerate && <span className="text-[11px] text-text-tertiary">You need review moderation permission.</span>}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {query.hasNextPage && (
        <div className="flex justify-center pt-1">
          <Button variant="outline" onClick={() => void query.fetchNextPage()} disabled={query.isFetchingNextPage}>
            {query.isFetchingNextPage ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Load more
          </Button>
        </div>
      )}

      <ModerationDialog
        open={decision != null}
        title={decision?.action === "publish" ? "Publish this listing?" : "Reject this listing?"}
        description={
          decision?.action === "publish"
            ? `This will make ${decision?.venue.name ?? "this restaurant"} visible on Travio and approve the owner's claim.`
            : `This will reject the pending claim for ${decision?.venue.name ?? "this restaurant"}. The draft will stay unpublished.`
        }
        confirmLabel={decision?.action === "publish" ? "Publish listing" : "Reject listing"}
        confirmVariant={decision?.action === "reject" ? "destructive" : "default"}
        noteLabel="Note to owner (optional)"
        notePlaceholder={decision?.action === "reject" ? "Explain what needs to be fixed or verified." : "Optional note for the audit trail."}
        loading={publishMutation.isPending}
        onClose={() => setDecision(null)}
        onConfirm={(note) => {
          if (!decision) return;
          publishMutation.mutate({ venue: decision.venue, action: decision.action, note });
        }}
      />
    </div>
  );
}
