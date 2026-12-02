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
  MessageSquareQuote,
  RefreshCw,
  Reply,
  Star,
  Store,
  UserRound,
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
  listPendingRestaurantResponses,
  moderateRestaurantResponse,
  RESTAURANT_PENDING_RESPONSES_QUERY_KEY,
} from "@/services/restaurantVenueAdminService";
import type {
  PendingRestaurantResponse,
  RestaurantResponseAction,
} from "@/services/restaurantVenueAdminService";
import { ModerationDialog } from "./ModerationDialog";

const PAGE_LIMIT = 20;

interface Decision {
  response: PendingRestaurantResponse;
  action: RestaurantResponseAction;
}

function ResponseSkeleton() {
  return (
    <div className="rounded-xl border border-border bg-surface-base p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-3 w-24" />
        </div>
        <Skeleton className="h-5 w-20 rounded-full" />
      </div>
      <Skeleton className="mt-5 h-16 w-full" />
      <Skeleton className="mt-4 h-20 w-full" />
      <Skeleton className="mt-5 h-8 w-32" />
    </div>
  );
}

function ResponseCard({
  response,
  highlighted,
  canDecide,
  busy,
  onDecide,
}: {
  response: PendingRestaurantResponse;
  highlighted: boolean;
  canDecide: boolean;
  busy: boolean;
  onDecide: (action: RestaurantResponseAction) => void;
}) {
  return (
    <article
      id={`restaurant-response-${response.id}`}
      aria-label={`Owner reply for ${response.venueName || "restaurant"}`}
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
            {response.venueName || "Unknown venue"}
          </h2>
          <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-[11px] text-text-tertiary">
            <UserRound className="h-3 w-3" />
            {response.authorName || "Venue team"}
            {response.authorRole ? ` · ${response.authorRole.toLowerCase()}` : ""}
            {response.authorEmail ? ` · ${response.authorEmail}` : ""}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1.5">
          <span className="inline-flex items-center rounded-full border border-status-pending/30 bg-status-pending/10 px-2 py-0.5 text-[10px] font-semibold text-status-pending-text">
            PENDING
          </span>
          {response.review && (
            <span className="inline-flex items-center gap-0.5 text-[11px] text-text-tertiary">
              <Star className="h-3 w-3 fill-status-pending text-status-pending" />
              {response.review.rating.toFixed(1)} review
            </span>
          )}
        </div>
      </div>

      {response.review && (
        <div className="mt-4 rounded-lg border border-border bg-surface-base p-3">
          <p className="text-[11px] font-medium text-text-tertiary">Replying to</p>
          {response.review.title && (
            <p className="mt-1 text-xs font-medium text-text-primary">{response.review.title}</p>
          )}
          <p className="mt-1 line-clamp-3 text-xs leading-5 text-text-secondary">
            {response.review.body}
          </p>
        </div>
      )}

      <div className="mt-3 flex gap-2 rounded-lg bg-surface-muted p-3">
        <MessageSquareQuote className="h-3.5 w-3.5 shrink-0 text-text-tertiary" />
        <p className="whitespace-pre-wrap break-words text-xs leading-5 text-text-secondary">
          {response.body}
        </p>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
        <span
          className="inline-flex items-center gap-1 text-[11px] text-text-tertiary"
          title={formatDateTime(response.createdAt)}
        >
          <Clock className="h-3 w-3" />
          {timeAgo(response.createdAt)}
        </span>
        {canDecide && (
          <div className="flex items-center gap-2">
            {response.venueSlug && (
              <a
                href={`/restaurants/${response.venueSlug}`}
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

export function ResponsesTab() {
  const queryClient = useQueryClient();
  const { can } = usePermission();
  const canDecide = can("reviews.moderate");

  const [searchParams, setSearchParams] = useSearchParams();
  const responseIdFromUrl = searchParams.get("responseId");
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
    queryKey: RESTAURANT_PENDING_RESPONSES_QUERY_KEY,
    queryFn: ({ pageParam, signal }) =>
      listPendingRestaurantResponses({ limit: PAGE_LIMIT, cursor: pageParam, signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.pagination.nextCursor ?? undefined,
    refetchOnWindowFocus: false,
  });

  const responses = useMemo(() => data?.pages.flatMap((page) => page.responses) ?? [], [data]);

  useEffect(() => {
    if (!responseIdFromUrl || deepLinkHandled.current === responseIdFromUrl) return;
    if (responses.some((response) => response.id === responseIdFromUrl)) {
      deepLinkHandled.current = responseIdFromUrl;
      const element = document.getElementById(`restaurant-response-${responseIdFromUrl}`);
      if (typeof element?.scrollIntoView === "function") {
        element.scrollIntoView({ behavior: "smooth", block: "center" });
      }
      return;
    }
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [responseIdFromUrl, responses, hasNextPage, isFetchingNextPage, fetchNextPage]);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "restaurant-responses"] });
  };

  const decisionMutation = useMutation({
    mutationFn: moderateRestaurantResponse,
    onSuccess: (_result, variables) => {
      toast.success(variables.action === "publish" ? "Reply published." : "Reply rejected.");
      refresh();
      if (responseIdFromUrl === variables.responseId) {
        const params = new URLSearchParams(searchParams);
        params.delete("responseId");
        setSearchParams(params, { replace: true });
      }
      setDecision(null);
    },
    onError: (error, variables) => {
      toast.error(
        getRestaurantVenueAdminErrorMessage(
          error,
          variables.action === "publish" ? "Failed to publish reply" : "Failed to reject reply",
        ),
      );
      if (getRestaurantVenueAdminErrorStatus(error) === 409) refresh();
      setDecision(null);
    },
  });

  const clearDeepLink = () => {
    const params = new URLSearchParams(searchParams);
    params.delete("responseId");
    setSearchParams(params, { replace: true });
  };

  const linkedResponseMissing =
    !!responseIdFromUrl &&
    !isLoading &&
    !hasNextPage &&
    !isFetchingNextPage &&
    !responses.some((response) => response.id === responseIdFromUrl);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Badge variant={responses.length > 0 ? "warning" : "secondary"} className="gap-1.5">
            <Reply className="h-3 w-3" />
            {isLoading ? "—" : responses.length} shown{hasNextPage ? "+" : ""}
          </Badge>
          <p className="text-xs text-text-tertiary">
            Venue replies to reviews, held until a moderator publishes them.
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
          You can read pending replies but cannot publish or reject them.
        </p>
      )}

      {linkedResponseMissing && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface-muted px-3 py-2 text-xs text-text-secondary">
          <span>The linked reply is no longer pending. It may have already been moderated.</span>
          <Button variant="ghost" size="sm" onClick={clearDeepLink}>
            Dismiss
          </Button>
        </div>
      )}

      {isLoading ? (
        <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 3 }).map((_, index) => (
            <ResponseSkeleton key={index} />
          ))}
        </div>
      ) : isError ? (
        <div className="rounded-xl border border-border bg-surface-base">
          <SectionError
            message="Failed to load pending owner replies"
            onRetry={() => void refetch()}
          />
        </div>
      ) : responses.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-border bg-surface-base py-16 text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-surface-muted">
            <Inbox className="h-6 w-6 text-text-tertiary" />
          </div>
          <p className="text-sm font-medium text-text-primary">No replies waiting</p>
          <p className="mt-1 text-xs text-text-tertiary">
            Venue responses to reviews will appear here before going live.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
          {responses.map((response) => (
            <ResponseCard
              key={response.id}
              response={response}
              highlighted={response.id === responseIdFromUrl}
              canDecide={canDecide}
              busy={decisionMutation.isPending}
              onDecide={(action) => setDecision({ response, action })}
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
        title={decision?.action === "publish" ? "Publish owner reply" : "Reject owner reply"}
        description={
          decision?.action === "publish"
            ? `This reply will appear under the review on ${decision?.response.venueName || "the restaurant"}.`
            : `The reply stays hidden and the venue team is told it was not published.`
        }
        confirmLabel={decision?.action === "publish" ? "Publish reply" : "Reject reply"}
        confirmVariant={decision?.action === "reject" ? "destructive" : "default"}
        noteLabel={decision?.action === "reject" ? "Reason for the venue" : "Admin note (optional)"}
        notePlaceholder={
          decision?.action === "reject"
            ? "e.g. Shares private guest information or is abusive."
            : "Record why this decision was made."
        }
        noteRequired={decision?.action === "reject"}
        loading={decisionMutation.isPending}
        onClose={() => setDecision(null)}
        onConfirm={(note) => {
          if (!decision) return;
          decisionMutation.mutate({
            responseId: decision.response.id,
            action: decision.action,
            reason: note,
          });
        }}
      />
    </div>
  );
}
