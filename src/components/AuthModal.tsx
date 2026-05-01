import { 
  PencilCircle,
  X,
} from "@phosphor-icons/react";
import { m, AnimatePresence } from "framer-motion";
import { SignInForm } from "../SignInForm";

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function AuthModal({ isOpen, onClose }: AuthModalProps) {
  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 flex items-center justify-center z-50">
          <m.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/40 backdrop-blur-sm"
          />
          <m.div
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.9, opacity: 0 }}
            className="relative w-full max-w-md bg-surface p-8 rounded-3xl shadow-2xl border border-border-subtle"
          >
            <div className="flex flex-col items-center gap-4 mb-8">
              <div className="w-16 h-16 rounded-2xl bg-primary flex items-center justify-center shadow-lg">
                <PencilCircle size={40} weight="fill" className="text-white" />
              </div>
              <div className="text-center">
                <h2 className="text-2xl font-bold tracking-tight">Welcome to voiddraw</h2>
                <p className="text-text-muted text-sm mt-1">Sign in to sync your drawings to the cloud</p>
              </div>
            </div>
            <SignInForm />
            <button 
              onClick={onClose}
              className="absolute top-4 right-4 text-text-muted hover:text-text-main"
            >
              <X size={20} />
            </button>
          </m.div>
        </div>
      )}
    </AnimatePresence>
  );
}
