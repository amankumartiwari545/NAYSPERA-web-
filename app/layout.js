import "./globals.css";
import { AppProvider } from "./providers";
import ToastViewport from "@/components/ui/ToastViewport";

export const metadata = {
  title: "NAYSPERA — Reserve Your VIP Username",
  description:
    "Reserve your NAYSPERA VIP username and join the founders circle for early access.",
  icons: {
    icon:
      "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='16' fill='%23070b0a'/%3E%3Cpath d='M20 46 32 18l12 28h-7l-5-13-5 13z' fill='%2379e0aa'/%3E%3C/svg%3E",
  },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <AppProvider>
          {children}
          <ToastViewport />
        </AppProvider>
      </body>
    </html>
  );
}
