"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Relit la page à intervalle régulier, tant qu'on la regarde et qu'on n'y saisit rien. */
export function AutoRefresh({ seconds = 20 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const read = () => {
      const typing = document.activeElement?.matches("input, select, textarea");
      if (document.visibilityState === "visible" && !typing) router.refresh();
    };
    const timer = setInterval(read, seconds * 1000);
    document.addEventListener("visibilitychange", read);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", read);
    };
  }, [router, seconds]);
  return null;
}
