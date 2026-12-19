import { ClimateApp } from "@/components/climate/ClimateApp";
import { InstallPrompt } from "@/components/InstallPrompt";
import { UpdatePrompt } from "@/components/UpdatePrompt";

/** PWA 独立站点的唯一入口:保留原旅居气候模块。 */
export default function App() {
  return (
    <>
      <ClimateApp />
      <UpdatePrompt />
      <InstallPrompt />
    </>
  );
}
