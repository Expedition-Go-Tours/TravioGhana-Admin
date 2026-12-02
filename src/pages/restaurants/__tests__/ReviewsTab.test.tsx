import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/test/test-utils";

const permissionState = vi.hoisted(() => ({ canModerate: true }));

vi.mock("@/hooks/usePermission", () => ({
  usePermission: () => ({
    can: (key: string) => (key === "reviews.moderate" ? permissionState.canModerate : true),
    isSuperAdmin: permissionState.canModerate,
    adminRole: { id: "role_1", name: "reviewer", permissions: ["reviews.view"] },
    loading: false,
    setAdminRole: () => {},
  }),
}));

vi.mock("@/services/restaurantVenueAdminService", () => ({
  RESTAURANT_PENDING_REVIEWS_QUERY_KEY: ["admin", "restaurant-reviews", "pending"],
  listPendingRestaurantReviews: vi.fn(),
  moderateRestaurantReview: vi.fn(),
  getRestaurantVenueAdminErrorMessage: (_error: unknown, fallback: string) => fallback,
  getRestaurantVenueAdminErrorStatus: () => undefined,
}));

import {
  listPendingRestaurantReviews,
  moderateRestaurantReview,
} from "@/services/restaurantVenueAdminService";
import type { PendingRestaurantReview } from "@/services/restaurantVenueAdminService";
import { ReviewsTab } from "../components/ReviewsTab";

const review = {
  id: "review_1",
  venueId: "venue_1",
  venueName: "Danny's Place",
  venueSlug: "dannys-place-teshie",
  authorName: "Ama Mensah",
  rating: 4,
  title: "Lovely terrace",
  body: "The jollof was excellent and the staff were kind.",
  createdAt: new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString(),
} as PendingRestaurantReview;

const ROUTE = "/admin/restaurants?tab=reviews";

beforeEach(() => {
  vi.clearAllMocks();
  permissionState.canModerate = true;
  vi.mocked(listPendingRestaurantReviews).mockResolvedValue({
    reviews: [review],
    pagination: { limit: 20, hasMore: false, nextCursor: null },
  });
  vi.mocked(moderateRestaurantReview).mockResolvedValue(review);
});

describe("ReviewsTab", () => {
  it("renders the pending review with venue, author, rating and body", async () => {
    renderWithProviders(<ReviewsTab />, { initialEntries: [ROUTE] });

    const card = await screen.findByLabelText("Review of Danny's Place");
    expect(within(card).getByText("Danny's Place")).toBeInTheDocument();
    expect(within(card).getByText(/Ama Mensah/)).toBeInTheDocument();
    expect(within(card).getByText("Lovely terrace")).toBeInTheDocument();
    expect(within(card).getByText(/The jollof was excellent/)).toBeInTheDocument();
    expect(within(card).getByText("PENDING")).toBeInTheDocument();
    expect(within(card).getByLabelText("4 out of 5 stars")).toBeInTheDocument();
  });

  it("approves a review", async () => {
    renderWithProviders(<ReviewsTab />, { initialEntries: [ROUTE] });

    const card = await screen.findByLabelText("Review of Danny's Place");
    await userEvent.click(within(card).getByRole("button", { name: "Approve" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Approve review" }));

    await waitFor(() =>
      expect(moderateRestaurantReview).toHaveBeenCalledWith(
        { reviewId: "review_1", action: "approve", reason: "" },
        expect.objectContaining({ client: expect.anything() }),
      ),
    );
    expect(await screen.findByText(/Review approved/)).toBeInTheDocument();
  });

  it("requires a reason before rejecting a review", async () => {
    renderWithProviders(<ReviewsTab />, { initialEntries: [ROUTE] });

    const card = await screen.findByLabelText("Review of Danny's Place");
    await userEvent.click(within(card).getByRole("button", { name: "Reject" }));

    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Reject review" }));
    expect(await screen.findByText(/Add a short reason/)).toBeInTheDocument();
    expect(moderateRestaurantReview).not.toHaveBeenCalled();

    await userEvent.type(within(dialog).getByLabelText(/Reason \(required\)/i), "Spam");
    await userEvent.click(within(dialog).getByRole("button", { name: "Reject review" }));

    await waitFor(() =>
      expect(moderateRestaurantReview).toHaveBeenCalledWith(
        { reviewId: "review_1", action: "reject", reason: "Spam" },
        expect.anything(),
      ),
    );
  });

  it("hides decisions without the moderate permission", async () => {
    permissionState.canModerate = false;

    renderWithProviders(<ReviewsTab />, { initialEntries: [ROUTE] });

    const card = await screen.findByLabelText("Review of Danny's Place");
    expect(within(card).queryByRole("button", { name: "Approve" })).not.toBeInTheDocument();
    expect(within(card).queryByRole("button", { name: "Reject" })).not.toBeInTheDocument();
    expect(screen.getByText(/cannot approve or reject them/i)).toBeInTheDocument();
  });
});
