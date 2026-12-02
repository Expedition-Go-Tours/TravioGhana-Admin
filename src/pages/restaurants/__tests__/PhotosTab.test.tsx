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
  RESTAURANT_PENDING_PHOTOS_QUERY_KEY: ["admin", "restaurant-photos", "pending"],
  listPendingRestaurantPhotos: vi.fn(),
  moderateRestaurantPhoto: vi.fn(),
  getRestaurantVenueAdminErrorMessage: (_error: unknown, fallback: string) => fallback,
  getRestaurantVenueAdminErrorStatus: () => undefined,
}));

import {
  listPendingRestaurantPhotos,
  moderateRestaurantPhoto,
} from "@/services/restaurantVenueAdminService";
import type { RestaurantVenuePhoto } from "@/services/restaurantVenueAdminService";
import { PhotosTab } from "../components/PhotosTab";

const photo = {
  id: "photo_1",
  url: "https://res.cloudinary.com/demo/image/upload/restaurants/ghana/danny-1.jpg",
  caption: "Terrace at sunset",
  position: 3,
  status: "PENDING",
  source: "OWNER",
  createdAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
  moderatedAt: null,
  flagReason: null,
  venueName: "Danny's Place",
  venueSlug: "dannys-place-teshie",
} as RestaurantVenuePhoto;

const ROUTE = "/admin/restaurants?tab=photos";

beforeEach(() => {
  vi.clearAllMocks();
  permissionState.canModerate = true;
  vi.mocked(listPendingRestaurantPhotos).mockResolvedValue({ photos: [photo] });
  vi.mocked(moderateRestaurantPhoto).mockResolvedValue(photo);
});

describe("PhotosTab", () => {
  it("renders pending photos with their venue, caption and age", async () => {
    renderWithProviders(<PhotosTab />, { initialEntries: [ROUTE] });

    const card = await screen.findByLabelText("Photo for Danny's Place");
    expect(within(card).getByText("Danny's Place")).toBeInTheDocument();
    expect(within(card).getByText("dannys-place-teshie")).toBeInTheDocument();
    expect(within(card).getByText("Terrace at sunset")).toBeInTheDocument();
    expect(within(card).getByText("PENDING")).toBeInTheDocument();
    expect(within(card).getByRole("button", { name: "Publish" })).toBeInTheDocument();
  });

  it("publishes a photo from the card", async () => {
    renderWithProviders(<PhotosTab />, { initialEntries: [ROUTE] });

    const card = await screen.findByLabelText("Photo for Danny's Place");
    await userEvent.click(within(card).getByRole("button", { name: "Publish" }));

    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Publish photo" }));

    await waitFor(() =>
      expect(moderateRestaurantPhoto).toHaveBeenCalledWith(
        { photoId: "photo_1", action: "publish", reason: "" },
        expect.objectContaining({ client: expect.anything() }),
      ),
    );
    expect(await screen.findByText(/Photo published/)).toBeInTheDocument();
  });

  it("requires a reason before rejecting a photo", async () => {
    renderWithProviders(<PhotosTab />, { initialEntries: [ROUTE] });

    const card = await screen.findByLabelText("Photo for Danny's Place");
    await userEvent.click(within(card).getByRole("button", { name: "Reject" }));

    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Reject photo" }));

    expect(await screen.findByText(/Add a short reason/)).toBeInTheDocument();
    expect(moderateRestaurantPhoto).not.toHaveBeenCalled();

    await userEvent.type(within(dialog).getByLabelText(/Reason for the owner/i), "Blurry duplicate");
    await userEvent.click(within(dialog).getByRole("button", { name: "Reject photo" }));

    await waitFor(() =>
      expect(moderateRestaurantPhoto).toHaveBeenCalledWith(
        { photoId: "photo_1", action: "reject", reason: "Blurry duplicate" },
        expect.anything(),
      ),
    );
  });

  it("hides decision buttons without the moderate permission", async () => {
    permissionState.canModerate = false;

    renderWithProviders(<PhotosTab />, { initialEntries: [ROUTE] });

    const card = await screen.findByLabelText("Photo for Danny's Place");
    expect(within(card).queryByRole("button", { name: "Publish" })).not.toBeInTheDocument();
    expect(within(card).queryByRole("button", { name: "Reject" })).not.toBeInTheDocument();
    expect(screen.getByText(/cannot publish or reject them/i)).toBeInTheDocument();
  });

  it("shows an empty state when nothing is waiting", async () => {
    vi.mocked(listPendingRestaurantPhotos).mockResolvedValueOnce({ photos: [] });

    renderWithProviders(<PhotosTab />, { initialEntries: [ROUTE] });

    expect(await screen.findByText("No photos waiting")).toBeInTheDocument();
  });
});
