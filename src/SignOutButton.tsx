"use client";
import { useAuthActions } from "@convex-dev/auth/react";
import { useConvexAuth } from "convex/react";

import { SignOut } from "@phosphor-icons/react";

export function SignOutButton() {
  const { signOut } = useAuthActions();

  return (
    <button
      title="Sign Out"
      className="p-1.5 rounded-lg text-text-muted hover:bg-canvas hover:text-text-main transition-all"
      onClick={() => void signOut()}
    >
      <SignOut size={20} weight="bold" />
    </button>
  );
}
