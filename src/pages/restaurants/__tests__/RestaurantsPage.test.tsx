import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/test/test-utils";

vi.mock("@/hooks/usePermission", () => ({
  usePermission: () => ({
    can: () => true,
    isSuperAdmin: true,
    adminRole: { id: "role_1", name: "super_admin", permissions: [] },
    loading: false,
    setAdminRole: () => {},
  }),
}));

vi.mock("@/services/restaurantClaimService", () => ({
  RESTAURANT_CLAIMS_QUERY_KEY: ["admin", "restaurant-claims"],
  listPendingRestaurantClaims: vi.fn(),
  resolveRestaurantClaim: vi.fn(),
  getRestaurantClaimErrorMessage: (_error: unknown, fallback: string) => fallback,
  getRestaurantClaimErrorStatus: () => undefined,
}));

vi.mock("@/services/restaurantVenueAdminService", () => ({
  RESTAURANT_PENDING_PHOTOS_QUERY_KEY: ["admin", "restaurant-photos", "pending"],
  RESTAURANT_PENDING_REVIEWS_QUERY_KEY: ["admin", "restaurant-reviews", "pending"],
  RESTAURANT_PENDING_RESPONSES_QUERY_KEY: ["admin", "restaurant-responses", "pending"],
  RESTAURANT_DRAFTS_QUERY_KEY: ["admin", "restaurant-venues", "drafts"],
  listAdminRestaurantVenues: vi.fn(),
  publishRestaurantVenue: vi.fn(),
  listPendingRestaurantPhotos: vi.fn(),
  listPendingRestaurantReviews: vi.fn(),
  listPendingRestaurantResponses: vi.fn(),
  moderateRestaurantPhoto: vi.fn(),
  moderateRestaurantReview: vi.fn(),
  moderateRestaurantResponse: vi.fn(),
  searchRestaurantVenues: vi.fn(),
  getRestaurantVenueAdminErrorMessage: (_error: unknown, fallback: string) => fallback,
  getRestaurantVenueAdminErrorStatus: () => undefined,
}));

vi.mock("@/services/restaurantVenueOfferService", () => ({
  RESTAURANT_VENUE_OFFERS_QUERY_KEY: (venueId: string) => ["admin", "restaurant-venue-offers", venueId],
  listRestaurantVenueOffers: vi.fn(),
  createRestaurantVenueOffer: vi.fn(),
  updateRestaurantVenueOffer: vi.fn(),
  deleteRestaurantVenueOffer: vi.fn(),
  getRestaurantVenueOfferErrorMessage: (_error: unknown, fallback: string) => fallback,
  offerToRestaurantVenueOfferInput: vi.fn(),
}));

import {
  listAdminRestaurantVenues,
  listPendingRestaurantPhotos,
  listPendingRestaurantReviews,
  listPendingRestaurantResponses,
} from "@/services/restaurantVenueAdminService";
import { listPendingRestaurantClaims } from "@/services/restaurantClaimService";
import RestaurantsPage from "../RestaurantsPage";

const emptyPage = { limit: 20, hasMore: false, nextCursor: null };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listPendingRestaurantClaims).mockResolvedValue({
    claims: [],
    pagination: emptyPage,
  });
  vi.mocked(listAdminRestaurantVenues).mockResolvedValue({
    venues: [],
    pagination: emptyPage,
  });
  vi.mocked(listPendingRestaurantPhotos).mockResolvedValue({ photos: [] });
  vi.mocked(listPendingRestaurantReviews).mockResolvedValue({
    reviews: [],
    pagination: emptyPage,
  });
  vi.mocked(listPendingRestaurantResponses).mockResolvedValue({
    responses: [],
    pagination: emptyPage,
  });
});

describe("RestaurantsPage", () => {
  it("renders every restaurant queue as a tab and marks the URL tab active", async () => {
    renderWithProviders(<RestaurantsPage />, {
      initialEntries: ["/admin/restaurants?tab=photos"],
    });

    const nav = screen.getByRole("navigation", { name: "Restaurant sections" });
    expect(within(nav).getAllByRole("button").map((button) => button.textContent)).toEqual([
      expect.stringContaining("Draft listings"),
      expect.stringContaining("Claims"),
      expect.stringContaining("Photos"),
      expect.stringContaining("Reviews"),
      expect.stringContaining("Owner replies"),
      expect.stringContaining("Offers"),
    ]);
    expect(within(nav).getByRole("button", { name: /Photos/ })).toHaveAttribute(
      "aria-current",
      "page",
    );

    expect(await screen.findByText("No photos waiting")).toBeInTheDocument();
  });

  it("switches tabs in place and shows the selected queue", async () => {
    renderWithProviders(<RestaurantsPage />, {
      initialEntries: ["/admin/restaurants"],
    });

    // Defaults to draft listings when no tab is given.
    expect(await screen.findByText("No draft listings")).toBeInTheDocument();

    const nav = screen.getByRole("navigation", { name: "Restaurant sections" });
    await userEvent.click(within(nav).getByRole("button", { name: /Claims/ }));

    await waitFor(() =>
      expect(within(nav).getByRole("button", { name: /Claims/ })).toHaveAttribute(
        "aria-current",
        "page",
      ),
    );
    await userEvent.click(within(nav).getByRole("button", { name: /Reviews/ }));

    await waitFor(() =>
      expect(within(nav).getByRole("button", { name: /Reviews/ })).toHaveAttribute(
        "aria-current",
        "page",
      ),
    );
    expect(await screen.findByText("No reviews waiting")).toBeInTheDocument();
  });

  it("shows a count pill for queues with work waiting", async () => {
    vi.mocked(listPendingRestaurantPhotos).mockResolvedValue({
      photos: [
        {
          id: "photo_1",
          url: "https://example.com/1.jpg",
          caption: null,
          position: 1,
          status: "PENDING",
          source: "OWNER",
          createdAt: new Date().toISOString(),
          moderatedAt: null,
          flagReason: null,
          venueName: "Danny's Place",
          venueSlug: "dannys-place-teshie",
        },
      ],
    });

    renderWithProviders(<RestaurantsPage />, {
      initialEntries: ["/admin/restaurants"],
    });

    const nav = screen.getByRole("navigation", { name: "Restaurant sections" });
    await waitFor(() =>
      expect(within(nav).getByRole("button", { name: /Photos/ }).textContent).toContain("1"),
    );
  });
});
