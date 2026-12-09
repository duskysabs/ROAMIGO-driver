"use client";

import Button from "@/components/ui/button";

export default function RefreshButton() {
  return <Button variant="quiet" onClick={() => window.location.reload()}>Refresh status</Button>;
}
