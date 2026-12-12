/**
 * Full-page account screens (sign up, log in, password reset, secure account, onboarding,
 * terms, privacy): the app column without the bottom nav, as on Instagram and TikTok.
 */
export default function AuthLayout({ children }: LayoutProps<"/">) {
  return <div className="mx-auto flex min-h-dvh w-full max-w-app flex-col bg-paper lg:shadow-1">{children}</div>;
}
