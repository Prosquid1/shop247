"use client";

import { ShoppingBag } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

const BASKET_STORAGE_KEY = "send247-store-basket";
const OPEN_BASKET_STORAGE_KEY = "send247-store-open-basket";

type StoredBasketEntry =
  | number
  | {
      quantity?: number;
    };

function readBasketCount(): number {
  if (typeof window === "undefined") return 0;

  try {
    const saved = window.localStorage.getItem(BASKET_STORAGE_KEY);
    const basket: Record<string, StoredBasketEntry> = saved
      ? (JSON.parse(saved) as Record<string, StoredBasketEntry>)
      : {};

    return Object.values(basket).reduce<number>((total, entry) => {
      const quantity =
        typeof entry === "number" ? entry : Number(entry.quantity);
      return total + (Number.isFinite(quantity) ? quantity : 0);
    }, 0);
  } catch {
    return 0;
  }
}

type CartButtonProps = {
  count?: number;
  onClick?: () => void;
};

export default function CartButton({ count, onClick }: CartButtonProps) {
  const router = useRouter();
  const [storedCount, setStoredCount] = useState(0);
  const basketCount = count ?? storedCount;

  useEffect(() => {
    if (count !== undefined) return;

    const refreshCount = () => setStoredCount(readBasketCount());

    refreshCount();
    window.addEventListener("storage", refreshCount);
    window.addEventListener("focus", refreshCount);

    return () => {
      window.removeEventListener("storage", refreshCount);
      window.removeEventListener("focus", refreshCount);
    };
  }, [count]);

  function handleClick() {
    if (onClick) {
      onClick();
      return;
    }

    window.localStorage.setItem(OPEN_BASKET_STORAGE_KEY, "1");
    router.push("/#products");
  }

  return (
    <button
      type="button"
      className="nav-icon-link nav-cart-button"
      onClick={handleClick}
    >
      <ShoppingBag size={18} />
      Cart
      {basketCount > 0 ? <span>{basketCount}</span> : null}
    </button>
  );
}
