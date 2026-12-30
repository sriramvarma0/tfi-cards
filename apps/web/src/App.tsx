import { BrowserRouter, Route, Routes } from "react-router-dom";
import { GameHomePage } from "./pages/GameHomePage";
import { HomePage } from "./pages/HomePage";
import { RoomPage } from "./pages/RoomPage";

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<GameHomePage />} />
        <Route path="/dev01" element={<HomePage />} />
        <Route path="/room/:code" element={<RoomPage />} />
        <Route path="*" element={<GameHomePage />} />
      </Routes>
    </BrowserRouter>
  );
}
