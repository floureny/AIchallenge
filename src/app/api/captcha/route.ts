import { connection } from "next/server";
import { createCaptcha } from "@/lib/captcha";

export async function GET() {
  await connection(); // 요청마다 새로 만든다 (미리 렌더링 금지)
  const { token, svg } = createCaptcha();
  return Response.json(
    { token, image: `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}` },
    { headers: { "Cache-Control": "no-store" } },
  );
}
