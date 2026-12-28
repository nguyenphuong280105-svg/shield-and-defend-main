"use client";

import React from "react";
import { AppStoreProvider } from "@/lib/store";
import { LandingPage } from "@/components/landing/LandingPage";

export default function HomePage() {
  return (
    <AppStoreProvider>
      <LandingPage />
    </AppStoreProvider>
  );
}
