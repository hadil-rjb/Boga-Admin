"use client";
import { useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useFeedback } from "./feedback";
import { useData } from "@/lib/data";

/** Le backend redirige vers /blog?connected=1 ou /blog?error=… après l'OAuth Google */
export default function OAuthResult() {
  const sp = useSearchParams(), router = useRouter();
  const { toast } = useFeedback();
  const { reload } = useData();
  useEffect(() => {
    const err = sp.get("error");
    if (sp.get("connected")) { toast("Search Console connected"); reload().finally(() => router.replace("/blog/settings")); }
    else if (err) { toast(err); router.replace("/blog/settings"); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}
