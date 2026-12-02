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
  RESTAURANT_PENDING_RESPONSES_QUERY_KEY: ["admin", "restaurant-responses", "pending"],
  listPendingRestaurantResponses: vi.fn(),
  moderateRestaurantResponse: vi.fn(),
  getRestaurantVenueAdminErrorMessage: (_error: unknown, fallback: string) => fallback,
  getRestaurantVenueAdminErrorStatus: () => undefined,
}));

import {
  listPendingRestaurantResponses,
  moderateRestaurantResponse,
} from "@/services/restaurantVenueAdminService";
import type { PendingRestaurantResponse } from "@/services/restaurantVenueAdminService";
import { ResponsesTab } from "../components/ResponsesTab";

const response = {
  id: "response_1",
  reviewId: "review_1",
  body: "Thank you Ama — glad the terrace worked for you. We'll pass this on to the kitchen.",
  status: "PENDING",
  authorRole: "OWNER",
  authorName: "Kwesi Owusu",
  authorPhoto: null,
  authorEmail: "owner@example.com",
  createdAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
  updatedAt: new Date().toISOString(),
  moderatedAt: null,
  flagReason: null,
  venueName: "Danny's Place",
  venueSlug: "dannys-place-teshie",
  review: {
    id: "review_1",
    rating: 4,
    title: "Lovely terrace",
    body: "The jollof was excellent and the staff were kind.",
  },
} as PendingRestaurantResponse;

const ROUTE = "/admin/restaurants?tab=responses";

beforeEach(() => {
  vi.clearAllMocks();
  permissionState.canModerate = true;
  vi.mocked(listPendingRestaurantResponses).mockResolvedValue({
    responses: [response],
    pagination: { limit: 20, hasMore: false, nextCursor: null },
  });
  vi.mocked(moderateRestaurantResponse).mockResolvedValue(response);
});

describe("ResponsesTab", () => {
  it("shows the owner reply beside the review it answers", async () => {
    renderWithProviders(<ResponsesTab />, { initialEntries: [ROUTE] });

    const card = await screen.findByLabelText("Owner reply for Danny's Place");
    expect(within(card).getByText("Danny's Place")).toBeInTheDocument();
    expect(within(card).getByText(/Kwesi Owusu/)).toBeInTheDocument();
    expect(within(card).getByText(/thank you ama/i)).toBeInTheDocument();
    expect(within(card).getByText("Lovely terrace")).toBeInTheDocument();
    expect(within(card).getByText(/The jollof was excellent/)).toBeInTheDocument();
  });

  it("publishes an owner reply", async () => {
    renderWithProviders(<ResponsesTab />, { initialEntries: [ROUTE] });

    const card = await screen.findByLabelText("Owner reply for Danny's Place");
    await userEvent.click(within(card).getByRole("button", { name: "Publish" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Publish reply" }));

    await waitFor(() =>
      expect(moderateRestaurantResponse).toHaveBeenCalledWith(
        { responseId: "response_1", action: "publish", reason: "" },
        expect.objectContaining({ client: expect.anything() }),
      ),
    );
    expect(await screen.findByText(/Reply published/)).toBeInTheDocument();
  });

  it("requires a reason before rejecting a reply", async () => {
    renderWithProviders(<ResponsesTab />, { initialEntries: [ROUTE] });

    const card = await screen.findByLabelText("Owner reply for Danny's Place");
    await userEvent.click(within(card).getByRole("button", { name: "Reject" }));

    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Reject reply" }));
    expect(await screen.findByText(/Add a short reason/)).toBeInTheDocument();
    expect(moderateRestaurantResponse).not.toHaveBeenCalled();

    await userEvent.type(within(dialog).getByLabelText(/Reason for the venue/i), "Shares guest details");
    await userEvent.click(within(dialog).getByRole("button", { name: "Reject reply" }));

    await waitFor(() =>
      expect(moderateRestaurantResponse).toHaveBeenCalledWith(
        { responseId: "response_1", action: "reject", reason: "Shares guest details" },
        expect.anything(),
      ),
    );
  });

  it("hides decisions without the moderate permission", async () => {
    permissionState.canModerate = false;

    renderWithProviders(<ResponsesTab />, { initialEntries: [ROUTE] });

    const card = await screen.findByLabelText("Owner reply for Danny's Place");
    expect(within(card).queryByRole("button", { name: "Publish" })).not.toBeInTheDocument();
    expect(within(card).queryByRole("button", { name: "Reject" })).not.toBeInTheDocument();
    expect(screen.getByText(/cannot publish or reject them/i)).toBeInTheDocument();
  });
});
