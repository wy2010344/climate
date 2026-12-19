import { ClimateApp } from "@/components/climate/ClimateApp";
import { UpdatePrompt } from "@/components/UpdatePrompt";

/** PWA 独立站点的唯一入口：直接承载原 toolkit 的旅居气候模块。 */
export default function App() {
  return (
    <>
      <ClimateApp />
      <UpdatePrompt />
    </>
  );
}
