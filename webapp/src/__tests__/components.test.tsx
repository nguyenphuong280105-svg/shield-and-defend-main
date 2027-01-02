import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import AppWorkspacePage from "@/app/app/page";
import LandingHomePage from "@/app/page";
import { BeforeAfterSlider } from "@/components/shield/BeforeAfterSlider";

describe("Defend & Shield Web UI", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.localStorage.setItem("ds_onboarding_seen_v1", "true");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/auth/me")) {
          return { ok: true, json: async () => ({ user: null }) };
        }
        if (url.includes("/api/audit/verify")) {
          return {
            ok: true,
            json: async () => ({
              valid: true,
              totalEntries: 0,
              latestHash: null,
              checkedAt: new Date().toISOString(),
            }),
          };
        }
        if (url.includes("/api/audit")) {
          return {
            ok: true,
            json: async () => ({ items: [], total: 0 }),
          };
        }
        return {
          ok: true,
          json: async () => ({ connected: false, mockMode: false }),
        };
      })
    );
  });

  it("renders Landing page with benefits, demo links, and FAQ", async () => {
    render(<LandingHomePage />);
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: /Bảo vệ ảnh chân dung & xác thực thực thể sống eKYC/i,
      })
    ).toBeInTheDocument();
    expect(screen.getByText("Lợi ích cốt lõi")).toBeInTheDocument();
    expect(screen.getByText("Câu hỏi thường gặp")).toBeInTheDocument();
  });

  it("renders App workspace with sidebar, charts, Shield FGSM/PGD, Defend consent, and Audit", async () => {
    render(<AppWorkspacePage />);

    expect(await screen.findByText("Hệ thống đang bảo vệ")).toBeInTheDocument();
    expect(screen.getByText("Hoạt động 7 ngày qua")).toBeInTheDocument();
    expect(screen.getByText("Phân bố kết quả")).toBeInTheDocument();

    // Navigate to Shield tab
    fireEvent.click(screen.getAllByRole("button", { name: "Shield" })[0]);
    expect(screen.getByText("Shield · Bảo vệ ảnh")).toBeInTheDocument();

    // The method selector exposes baseline and EoT/ensemble methods.
    expect(
      screen.getByRole("radio", { name: "PGD + EoT" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("radio", { name: /PGD \+ EoT \+ Ensemble/i })
    ).toBeInTheDocument();

    // Switch FGSM -> PGD
    fireEvent.click(screen.getByRole("radio", { name: "PGD" }));
    expect(
      screen.getByRole("button", { name: /Kích hoạt Shield \(PGD\)/i })
    ).toBeInTheDocument();

    // Navigate to Defend tab and verify consent requirement
    fireEvent.click(screen.getAllByRole("button", { name: "Danh tính" })[0]);
    expect(
      screen.getByRole("heading", { name: "Xác thực danh tính" })
    ).toBeInTheDocument();
    const startBtn = screen.getByRole("button", { name: /Bắt đầu xác thực/i });
    expect(startBtn).toBeDisabled();

    fireEvent.click(
      screen.getByRole("checkbox", {
        name: /Tôi đồng ý cho hệ thống thu hình ảnh khuôn mặt và giọng nói/i,
      })
    );
    expect(startBtn).toBeEnabled();

    // Navigate to Audit Log tab and verify chain check
    fireEvent.click(screen.getAllByRole("button", { name: "Lịch sử" })[0]);
    expect(screen.getByText("Lịch sử kiểm toán")).toBeInTheDocument();
    expect(screen.getByText("Chưa có bản ghi phù hợp")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Kiểm tra chuỗi" }));
    await waitFor(() => {
      expect(
        screen.getByText(/Chuỗi hash-chain hợp lệ \(0 bản ghi\)/i)
      ).toBeInTheDocument();
    });
  });

  it("supports keyboard navigation and heatmap toggle on BeforeAfterSlider", () => {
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

    fireEvent.click(screen.getByRole("button", { name: /Bản đồ nhiễu/i }));
    expect(screen.getByText("Đang hiện bản đồ nhiễu")).toBeInTheDocument();
  });

  it("validates invalid FastAPI URL inside BackendConfigModal", async () => {
    render(<AppWorkspacePage />);
    expect(await screen.findByText("Hệ thống đang bảo vệ")).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Cấu hình máy chủ API" })
    );
    expect(screen.getByText("Cấu hình máy chủ FastAPI")).toBeInTheDocument();

    const input = screen.getByLabelText("Base URL");
    fireEvent.change(input, { target: { value: "invalid-url" } });
    fireEvent.click(screen.getByRole("button", { name: "Lưu cấu hình" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /URL không hợp lệ/i
    );
  });
});
