import { ImageResponse } from "next/og";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OGImage() {
    return new ImageResponse(
        (
            <div
                style={{
                    width: "100%",
                    height: "100%",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    background: "#0d4f3d",
                    color: "#fff",
                }}
            >
                <div style={{ fontSize: 72, fontWeight: 700 }}>Ledgerline</div>
                <div style={{ fontSize: 34, marginTop: 16, color: "#cfe5dc" }}>
                    Let AI help with your money. Keep the final say.
                </div>
            </div>
        ),
        { ...size }
    );
}
