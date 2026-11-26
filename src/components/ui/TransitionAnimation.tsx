"use client";

import { useEffect } from "react";

export default function TransitionAnimation({
  isVisible,
  onComplete,
}: {
  isVisible: boolean;
  type?: "login" | "logout";
  onComplete?: () => void;
}) {
  useEffect(() => {
    if (isVisible && onComplete) {
      onComplete();
    }
  }, [isVisible, onComplete]);

  return null;
}
