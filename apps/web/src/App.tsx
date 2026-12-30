import { MotionConfig } from "framer-motion";
import { Suspense, lazy } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { GameHomePage } from "./pages/GameHomePage";

const HomePage = lazy(() =>
  import("./pages/HomePage").then((m) => ({ default: m.HomePage }))
);
const RoomPage = lazy(() =>
  import("./pages/RoomPage").then((m) => ({ default: m.RoomPage }))
);

function RouteLoader() {
  return (
    <div className="flex min-h-dvh items-center justify-center text-sm font-bold tracking-widest text-[#6E0D19] uppercase">
      Loading TFI Cards...
    </div>
  );
}

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <Suspense fallback={<RouteLoader />}>
          <Routes>
            <Route path="/" element={<GameHomePage />} />
            <Route path="/dev01" element={<HomePage />} />
            <Route path="/room/:code" element={<RoomPage />} />
            <Route path="*" element={<GameHomePage />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </MotionConfig>
  );
}
