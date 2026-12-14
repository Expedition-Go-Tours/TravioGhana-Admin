import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  BadgePercent,
  Building2,
  Image,
  MessageSquareQuote,
  Star,
  Store,
} from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { cn } from "@/lib/utils";
import { listPendingRestaurantClaims } from "@/services/restaurantClaimService";
import {
  listAdminRestaurantVenues,
  listPendingRestaurantPhotos,
  listPendingRestaurantResponses,
  listPendingRestaurantReviews,
} from "@/services/restaurantVenueAdminService";
import { ClaimsTab } from "./components/ClaimsTab";
import { DraftsTab } from "./components/DraftsTab";
import { PhotosTab } from "./components/PhotosTab";
import { ReviewsTab } from "./components/ReviewsTab";
import { ResponsesTab } from "./components/ResponsesTab";
import { OffersTab } from "./components/OffersTab";

type RestaurantTab = "drafts" | "claims" | "photos" | "reviews" | "responses" | "offers";

const TABS: {
  key: RestaurantTab;
  label: string;
  description: string;
  icon: typeof Store;
}[] = [
  {
    key: "drafts",
    label: "Draft listings",
    description: "Owner-submitted restaurants waiting for verification before going live",
    icon: Building2,
  },
  {
    key: "claims",
    label: "Claims",
    description: "Businesses asking to manage a restaurant listing",
    icon: Store,
  },
  {
    key: "photos",
    label: "Photos",
    description: "Owner uploads waiting to go live on the listing",
    icon: Image,
  },
  {
    key: "reviews",
    label: "Reviews",
    description: "Diner reviews held for moderation before publishing",
    icon: Star,
  },
  {
    key: "responses",
    label: "Owner replies",
    description: "Venue replies to reviews waiting to be published",
    icon: MessageSquareQuote,
  },
  {
    key: "offers",
    label: "Offers",
    description: "Special offers and discounts on a restaurant",
    icon: BadgePercent,
  },
];

const VALID_TABS = new Set<RestaurantTab>(TABS.map((tab) => tab.key));

/** Deep-link params owned by individual tabs; stale ones are cleared on switch. */
const TAB_PARAMS = ["claimId", "photoId", "reviewId", "responseId", "venueId"] as const;

interface QueueCount {
  count: number;
  more: boolean;
}

function useQueueCount(kind: "drafts" | "claims" | "photos" | "reviews" | "responses") {
  return useQuery({
    // Deliberately distinct from each tab's own query key: these are cheap
    // "how much is waiting" probes, not the queue the tab renders.
    queryKey: ["admin", "restaurant-queue-count", kind],
    queryFn: async (): Promise<QueueCount> => {
      if (kind === "drafts") {
        const data = await listAdminRestaurantVenues({ status: "DRAFT", limit: 20 });
        return { count: data.venues.length, more: data.pagination.hasMore };
      }
      if (kind === "claims") {
        const data = await listPendingRestaurantClaims({ limit: 20 });
        return { count: data.claims.length, more: data.pagination.hasMore };
      }
      if (kind === "photos") {
        const data = await listPendingRestaurantPhotos({ limit: 100 });
        return { count: data.photos.length, more: data.photos.length >= 100 };
      }
      if (kind === "reviews") {
        const data = await listPendingRestaurantReviews({ limit: 50 });
        return { count: data.reviews.length, more: data.pagination.hasMore };
      }
      const data = await listPendingRestaurantResponses({ limit: 50 });
      return { count: data.responses.length, more: data.pagination.hasMore };
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
}

function CountPill({ count, more, active }: { count: number; more: boolean; active: boolean }) {
  if (count <= 0) return null;
  return (
    <span
      className={cn(
        "tnum inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-semibold",
        active
          ? "bg-primary/10 text-primary"
          : "bg-surface-base text-text-tertiary ring-1 ring-border",
      )}
    >
      {count > 99 ? "99+" : `${count}${more ? "+" : ""}`}
    </span>
  );
}

export default function RestaurantsPage() {
  const [searchParams, setSearchParams] = useSearchParams();

  const requested = searchParams.get("tab") as RestaurantTab | null;
  const tab: RestaurantTab = requested && VALID_TABS.has(requested) ? requested : "drafts";
  const activeTab = TABS.find((item) => item.key === tab) ?? TABS[0];

  const drafts = useQueueCount("drafts");
  const claims = useQueueCount("claims");
  const photos = useQueueCount("photos");
  const reviews = useQueueCount("reviews");
  const responses = useQueueCount("responses");

  const counts: Partial<Record<RestaurantTab, QueueCount | undefined>> = {
    drafts: drafts.data,
    claims: claims.data,
    photos: photos.data,
    reviews: reviews.data,
    responses: responses.data,
  };

  const setTab = (next: RestaurantTab) => {
    const params = new URLSearchParams(searchParams);
    for (const key of TAB_PARAMS) params.delete(key);
    if (next === "drafts") params.delete("tab");
    else params.set("tab", next);
    setSearchParams(params, { replace: true });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Restaurants"
        subtitle="Claims, photo and review moderation, owner replies, and offers — one place for every restaurant decision."
      />

      <div className="sticky -top-4 z-20 -mx-1 border-b border-border bg-surface-muted px-1 md:-top-6 lg:-top-8">
        <nav
          aria-label="Restaurant sections"
          className="scrollbar-none flex gap-5 overflow-x-auto sm:gap-6"
        >
          {TABS.map((item) => {
            const active = item.key === tab;
            const count = counts[item.key];
            return (
              <button
                key={item.key}
                type="button"
                title={item.description}
                aria-current={active ? "page" : undefined}
                onClick={() => setTab(item.key)}
                className={cn(
                  "relative -mb-px flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-0.5 text-[13px] transition-colors",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2 focus-visible:ring-offset-surface-muted",
                  active
                    ? "border-primary font-semibold text-text-primary"
                    : "border-transparent font-medium text-text-tertiary hover:text-text-primary",
                )}
              >
                <item.icon className="h-3.5 w-3.5" aria-hidden="true" />
                {item.label}
                {count && (
                  <CountPill count={count.count} more={count.more} active={active} />
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div role="region" aria-label={activeTab.label}>
        {tab === "drafts" && <DraftsTab />}
        {tab === "claims" && <ClaimsTab />}
        {tab === "photos" && <PhotosTab />}
        {tab === "reviews" && <ReviewsTab />}
        {tab === "responses" && <ResponsesTab />}
        {tab === "offers" && <OffersTab />}
      </div>
    </div>
  );
}
