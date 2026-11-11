import { NextRequest, NextResponse } from "next/server";

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const address = url.searchParams.get("address");
  const chain = url.searchParams.get("chain") || "solana";

  if (!address) {
    return NextResponse.json(
      { error: "Address query parameter is required." },
      { status: 400, headers: { "Content-Type": "application/json" } }
    );
  }

  const redirectUrl =
    chain === "ethereum"
      ? new URL(`/api/wallet/ethereum/${address}`, req.url)
      : new URL(`/api/wallet/${address}`, req.url);

  return NextResponse.redirect(redirectUrl);
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const address = body.address;
  const chain = body.chain || "solana";

  if (!address) {
    return NextResponse.json(
      { error: "Address is required in request body." },
      { status: 400, headers: { "Content-Type": "application/json" } }
    );
  }

  const redirectUrl =
    chain === "ethereum"
      ? new URL(`/api/wallet/ethereum/${address}`, req.url)
      : new URL(`/api/wallet/${address}`, req.url);

  return NextResponse.redirect(redirectUrl);
}

