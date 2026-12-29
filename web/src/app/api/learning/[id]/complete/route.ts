import { NextRequest, NextResponse } from "next/server";

const BACKEND_URL = (process.env.FASTAPI_BACKEND_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");
const API_SECRET_KEY = process.env.API_SECRET_KEY || "";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const targetUrl = `${BACKEND_URL}/learning/${id}/complete`;

  try {
    const res = await fetch(targetUrl, {
      method: "POST",
      headers: {
        "X-API-Key": API_SECRET_KEY,
        "Content-Type": "application/json",
      },
    });

    if (!res.ok) {
      return NextResponse.json(
        { error: `Backend responded with ${res.status}` },
        { status: res.status }
      );
    }

    const data = await res.json();
    return NextResponse.json(data);
  } catch (err: any) {
    return NextResponse.json(
      { error: "Failed to connect to backend service", detail: err.message },
      { status: 502 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const targetUrl = `${BACKEND_URL}/learning/${id}/complete`;

  try {
    const res = await fetch(targetUrl, {
      method: "DELETE",
      headers: {
        "X-API-Key": API_SECRET_KEY,
        "Content-Type": "application/json",
      },
    });

    if (!res.ok) {
      return NextResponse.json(
        { error: `Backend responded with ${res.status}` },
        { status: res.status }
      );
    }

    const data = await res.json();
    return NextResponse.json(data);
  } catch (err: any) {
    return NextResponse.json(
      { error: "Failed to connect to backend service", detail: err.message },
      { status: 502 }
    );
  }
}
