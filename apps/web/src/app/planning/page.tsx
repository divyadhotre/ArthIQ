"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function PlanningRedirectPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/budgets");
  }, [router]);
  return null;
}
