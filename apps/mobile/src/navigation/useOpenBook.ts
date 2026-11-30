import { useRouter } from "expo-router";
import { useCallback } from "react";

/** Opens a Book's page, a sheet over the screen that opened it (`book/[id]`). */
export function useOpenBook(): (bookId: string) => void {
  const router = useRouter();
  return useCallback((bookId: string) => router.push({ pathname: "/book/[id]", params: { id: bookId } }), [router]);
}
