import { createRoot } from "react-dom/client";
import { ConvexAuthProvider } from "@convex-dev/auth/react";
import { ConvexReactClient } from "convex/react";
import { LazyMotion, domAnimation } from "framer-motion";
import "./index.css";
import App from "./App";
import { ErrorBoundary } from "./ErrorBoundary";

const convex = new ConvexReactClient(import.meta.env.VITE_CONVEX_URL as string);

createRoot(document.getElementById("root")!).render(
  <ConvexAuthProvider client={convex}>
    <LazyMotion features={domAnimation}>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </LazyMotion>
  </ConvexAuthProvider>,
);
