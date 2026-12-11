import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "SIMPRO | PT Sucofindo (Persero)",
};

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return children;
}
