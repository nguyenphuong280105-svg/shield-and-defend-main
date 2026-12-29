import { NextResponse } from "next/server";

export async function GET() {
  const enabled =
    process.env.NODE_ENV !== "production" ||
    process.env.EKYC_DEV_LOG === "true";

  return NextResponse.json({
    enabled,
    labels: enabled
      ? [
          { value: "", label: "Không gắn nhãn" },
          { value: "real", label: "Người thật (real)" },
          { value: "phone_photo", label: "Ảnh trên điện thoại (phone_photo)" },
          { value: "printed_photo", label: "Ảnh in (printed_photo)" },
          { value: "replay_video", label: "Video phát lại (replay_video)" },
          { value: "face_swap", label: "Ghép mặt (face_swap)" },
        ]
      : [],
  });
}
