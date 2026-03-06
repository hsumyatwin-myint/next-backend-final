import "./globals.css";

export const metadata = {
  title: "Library API",
  description: "Backend API for final examination",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className="antialiased">
        {children}
      </body>
    </html>
  );
}
