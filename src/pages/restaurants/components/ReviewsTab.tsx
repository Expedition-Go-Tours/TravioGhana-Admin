import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Check,
  Clock,
  ExternalLink,
  Inbox,
  Loader2,
  Quote,
  RefreshCw,
  Star,
  Store,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { SectionError } from "@/components/shared/SectionError";
import { usePermission } from "@/hooks/usePermission";
import { cn, formatDateTime, timeAgo } from "@/lib/utils";
import {
  getRestaurantVenueAdminErrorMessage,
  getRestaurantVenueAdminErrorStatus,
  listPendingRestaurantReviews,
  moderateRestaurantReview,
  RESTAURANT_PENDING_REVIEWS_QUERY_KEY,
} from "@/services/restaurantVenueAdminService";
import type {
  PendingRestaurantReview,
  RestaurantReviewAction,
} from "@/services/restaurantVenueAdminService";
import { ModerationDialog } from "./ModerationDialog";

const PAGE_LIMIT = 20;

interface Decision {
  review: PendingRestaurantReview;
  action: RestaurantReviewAction;
}

function Stars({ rating }: { rating: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${rating} out of 5 stars`}>
      {Array.from({ length: 5 }).map((_, index) => (
        <Star
          key={index}
          className={cn(
            "h-3.5 w-3.5",
            index < Math.round(rating)
              ? "fill-status-pending text-status-pending"
              : "text-border",
          )}
        />
      ))}
    </span>
  );
}

function ReviewSkeleton() {
  return (
    <div className="rounded-xl border border-border bg-surface-base p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-3 w-24" />
        </div>
        <Skeleton className="h-5 w-20 rounded-full" />
      </div>
      <Skeleton className="mt-5 h-3 w-full" />
      <Skeleton className="mt-2 h-3 w-4/5" />
      <Skeleton className="mt-5 h-8 w-32" />
    </div>
  );
}

function ReviewCard({
  review,
  highlighted,
  canDecide,
  busy,
  onDecide,
}: {
  review: PendingRestaurantReview;
  highlighted: boolean;
  canDecide: boolean;
  busy: boolean;
  onDecide: (action: RestaurantReviewAction) => void;
}) {
  return (
    <article
      id={`restaurant-review-${review.id}`}
      aria-label={`Review of ${review.venueName || "restaurant"}`}
      className={cn(
        "flex flex-col rounded-xl border bg-surface-base p-5 transition-shadow",
        highlighted
          ? "border-primary ring-2 ring-primary/30 shadow-[0_0_0_4px_rgba(59,130,246,0.08)]"
          : "border-border",
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-1.5 truncate text-sm font-semibold text-text-primary">
            <Store className="h-3.5 w-3.5 shrink-0 text-text-tertiary" />
            {review.venueName || "Unknown venue"}
          </h2>
          <p className="mt-1 text-[11px] text-text-tertiary">
            {review.authorName || "Anonymous diner"} · {timeAgo(review.createdAt)}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1.5">
          <Stars rating={review.rating} />
          <span className="inline-flex items-center rounded-full border border-status-pending/30 bg-status-pending/10 px-2 py-0.5 text-[10px] font-semibold text-status-pending-text">
            PENDING
          </span>
        </div>
      </div>

      {review.title && (
        <p className="mt-4 text-sm font-medium text-text-primary">{review.title}</p>
      )}

      <blockquote className="mt-3 flex gap-2 rounded-lg bg-surface-muted p-3">
        <Quote className="h-3.5 w-3.5 shrink-0 text-text-tertiary" />
        <p className="whitespace-pre-wrap break-words text-xs leading-5 text-text-secondary">
          {review.body}
        </p>
      </blockquote>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
        <span
          className="inline-flex items-center gap-1 text-[11px] text-text-tertiary"
          title={formatDateTime(review.createdAt)}
        >
          <Clock className="h-3 w-3" />
          {timeAgo(review.createdAt)}
        </span>
        {canDecide && (
          <div className="flex items-center gap-2">
            {review.venueSlug && (
              <a
                href={`/restaurants/${review.venueSlug}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
              >
                <ExternalLink className="h-3 w-3" />
                Venue
              </a>
            )}
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              disabled={busy}
              onClick={() => onDecide("reject")}
            >
              <X className="h-3.5 w-3.5" />
              Reject
            </Button>
            <Button
              size="sm"
              className="gap-1.5"
              disabled={busy}
              onClick={() => onDecide("approve")}
            >
              <Check className="h-3.5 w-3.5" />
              Approve
            </Button>
          </div>
        )}
      </div>
    </article>
  );
}

export function ReviewsTab() {
  const queryClient = useQueryClient();
  const { can } = usePermission();
  const canDecide = can("reviews.moderate");

  const [searchParams, setSearchParams] = useSearchParams();
  const reviewIdFromUrl = searchParams.get("reviewId");
  const deepLinkHandled = useRef<string | null>(null);

  const [decision, setDecision] = useState<Decision | null>(null);

  const {
    data,
    isLoading,
    isError,
    refetch,
    isFetching,
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery({
    queryKey: RESTAURANT_PENDING_REVIEWS_QUERY_KEY,
    queryFn: ({ pageParam, signal }) =>
      listPendingRestaurantReviews({ limit: PAGE_LIMIT, cursor: pageParam, signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.pagination.nextCursor ?? undefined,
    refetchOnWindowFocus: false,
  });

  const reviews = useMemo(() => data?.pages.flatMap((page) => page.reviews) ?? [], [data]);

  useEffect(() => {
    if (!reviewIdFromUrl || deepLinkHandled.current === reviewIdFromUrl) return;
    if (reviews.some((review) => review.id === reviewIdFromUrl)) {
      deepLinkHandled.current = reviewIdFromUrl;
      const element = document.getElementById(`restaurant-review-${reviewIdFromUrl}`);
      if (typeof element?.scrollIntoView === "function") {
        element.scrollIntoView({ behavior: "smooth", block: "center" });
      }
      return;
    }
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [reviewIdFromUrl, reviews, hasNextPage, isFetchingNextPage, fetchNextPage]);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "restaurant-reviews"] });
  };

  const decisionMutation = useMutation({
    mutationFn: moderateRestaurantReview,
    onSuccess: (_result, variables) => {
      toast.success(
        variables.action === "approve" ? "Review approved and published." : "Review rejected.",
      );
      refresh();
      if (reviewIdFromUrl === variables.reviewId) {
        const params = new URLSearchParams(searchParams);
        params.delete("reviewId");
        setSearchParams(params, { replace: true });
      }
      setDecision(null);
    },
    onError: (error, variables) => {
      toast.error(
        getRestaurantVenueAdminErrorMessage(
          error,
          variables.action === "approve" ? "Failed to approve review" : "Failed to reject review",
        ),
      );
      if (getRestaurantVenueAdminErrorStatus(error) === 409) refresh();
      setDecision(null);
    },
  });

  const clearDeepLink = () => {
    const params = new URLSearchParams(searchParams);
    params.delete("reviewId");
    setSearchParams(params, { replace: true });
  };

  const linkedReviewMissing =
    !!reviewIdFromUrl &&
    !isLoading &&
    !hasNextPage &&
    !isFetchingNextPage &&
    !reviews.some((review) => review.id === reviewIdFromUrl);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Badge variant={reviews.length > 0 ? "warning" : "secondary"} className="gap-1.5">
            <Clock className="h-3 w-3" />
            {isLoading ? "—" : reviews.length} shown{hasNextPage ? "+" : ""}
          </Badge>
          <p className="text-xs text-text-tertiary">
            Diner reviews held back until a moderator reads them.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="gap-1.5"
          onClick={() => void refetch()}
          disabled={isFetching}
        >
          <RefreshCw className={cn("h-3.5 w-3.5", isFetching && "animate-spin")} />
          Refresh
        </Button>
      </div>

      {!canDecide && (
        <p className="rounded-lg border border-border bg-surface-muted px-3 py-2 text-xs text-text-secondary">
          You can read pending reviews but cannot approve or reject them.
        </p>
      )}

      {linkedReviewMissing && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface-muted px-3 py-2 text-xs text-text-secondary">
          <span>The linked review is no longer pending. It may have already been moderated.</span>
          <Button variant="ghost" size="sm" onClick={clearDeepLink}>
            Dismiss
          </Button>
        </div>
      )}

      {isLoading ? (
        <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 3 }).map((_, index) => (
            <ReviewSkeleton key={index} />
          ))}
        </div>
      ) : isError ? (
        <div className="rounded-xl border border-border bg-surface-base">
          <SectionError
            message="Failed to load pending restaurant reviews"
            onRetry={() => void refetch()}
          />
        </div>
      ) : reviews.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-border bg-surface-base py-16 text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-surface-muted">
            <Inbox className="h-6 w-6 text-text-tertiary" />
          </div>
          <p className="text-sm font-medium text-text-primary">No reviews waiting</p>
          <p className="mt-1 text-xs text-text-tertiary">
            New diner reviews will appear here before going live.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
          {reviews.map((review) => (
            <ReviewCard
              key={review.id}
              review={review}
              highlighted={review.id === reviewIdFromUrl}
              canDecide={canDecide}
              busy={decisionMutation.isPending}
              onDecide={(action) => setDecision({ review, action })}
            />
          ))}
        </div>
      )}

      {hasNextPage && (
        <div className="flex justify-center">
          <Button
            variant="outline"
            onClick={() => void fetchNextPage()}
            disabled={isFetchingNextPage}
            className="gap-2"
          >
            {isFetchingNextPage ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
            {isFetchingNextPage ? "Loading…" : "Load more"}
          </Button>
        </div>
      )}

      <ModerationDialog
        open={Boolean(decision)}
        title={decision?.action === "approve" ? "Approve review" : "Reject review"}
        description={
          decision?.action === "approve"
            ? `This ${decision?.review.rating}-star review will appear on ${decision?.review.venueName || "the restaurant"} and count toward its rating.`
            : `The review stays hidden and the diner is told it was not approved.`
        }
        confirmLabel={decision?.action === "approve" ? "Approve review" : "Reject review"}
        confirmVariant={decision?.action === "reject" ? "destructive" : "default"}
        noteLabel={decision?.action === "reject" ? "Reason" : "Admin note (optional)"}
        notePlaceholder={
          decision?.action === "reject"
            ? "e.g. Abusive language, spam, or not about this venue."
            : "Record why this decision was made."
        }
        noteRequired={decision?.action === "reject"}
        loading={decisionMutation.isPending}
        onClose={() => setDecision(null)}
        onConfirm={(note) => {
          if (!decision) return;
          decisionMutation.mutate({
            reviewId: decision.review.id,
            action: decision.action,
            reason: note,
          });
        }}
      />
    </div>
  );
}
