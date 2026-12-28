import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import Page from "@/app/page";
import { BeforeAfterSlider } from "@/components/shield/BeforeAfterSlider";

describe("Defend & Shield Web UI", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ connected: false, mockMode: true }),
      }))
    );
  });

  it("renders Overview dashboard with seeded audit records and navigates across tabs", async () => {
    render(<Page />);

    expect(await screen.findByText("Hệ thống đang bảo vệ")).toBeInTheDocument();
    expect(screen.getByText("Hành động nhanh")).toBeInTheDocument();
    expect(screen.getByText("Hoạt động gần đây")).toBeInTheDocument();

    // Navigate to Shield tab via desktop nav button
    fireEvent.click(screen.getAllByRole("button", { name: "Shield" })[0]);
    expect(screen.getByText("Shield · Bảo vệ ảnh")).toBeInTheDocument();
    expect(
      screen.getByText("Vui lòng chọn ảnh trước khi kích hoạt Shield.")
    ).toBeInTheDocument();

    // Test epsilon presets
    fireEvent.click(screen.getByRole("button", { name: /Cao\s*0\.05/i }));
    expect(screen.getByText("ε = 0.05")).toBeInTheDocument();
    expect(screen.getByText("Chống AI mạnh")).toBeInTheDocument();

    // Navigate to Audit Log tab and filter/clear
    fireEvent.click(screen.getAllByRole("button", { name: "Lịch sử" })[0]);
    expect(screen.getByText("Lịch sử kiểm toán")).toBeInTheDocument();
    expect(screen.getByText("Dấu vết kiểm toán")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /Danh tính/i }));
    fireEvent.click(screen.getByRole("tab", { name: /Tất cả/i }));

    // Clear audit log with confirmation modal
    fireEvent.click(
      screen.getByRole("button", { name: "Xóa toàn bộ lịch sử" })
    );
    expect(screen.getByText("Xóa lịch sử kiểm toán?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Xoá" }));

    await waitFor(() => {
      expect(screen.getByText("Chưa có bản ghi nào")).toBeInTheDocument();
    });
  });

  it("supports keyboard navigation on BeforeAfterSlider", () => {
    render(
      <BeforeAfterSlider
        beforeSrc="data:image/png;base64,iVBORw0KGgo="
        afterSrc="data:image/png;base64,iVBORw0KGgo="
      />
    );
    const slider = screen.getByRole("slider");
    expect(slider).toHaveAttribute("aria-valuenow", "50");

    fireEvent.keyDown(slider, { key: "ArrowRight" });
    expect(slider).toHaveAttribute("aria-valuenow", "54");

    fireEvent.keyDown(slider, { key: "ArrowLeft" });
    expect(slider).toHaveAttribute("aria-valuenow", "50");
  });

  it("validates invalid FastAPI URL inside BackendConfigModal", async () => {
    render(<Page />);
    expect(await screen.findByText("Hệ thống đang bảo vệ")).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Cấu hình máy chủ API" })
    );
    expect(screen.getByText("Cấu hình máy chủ FastAPI")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("switch"));
    const input = screen.getByLabelText("Base URL");
    fireEvent.change(input, { target: { value: "invalid-url" } });
    fireEvent.click(screen.getByRole("button", { name: "Lưu cấu hình" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /URL không hợp lệ/i
    );
  });
});
