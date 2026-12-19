/**
 * Vite 下等价于 next/dynamic 的轻量实现：React.lazy + Suspense。
 * 独立站点没有 SSR，ssr 选项仅保留以兼容从 toolkit 迁来的调用写法。
 */
import { lazy, Suspense, type ComponentType, type ComponentProps, type ReactNode } from "react";

export function dynamic<P extends object>(
  loader: () => Promise<ComponentType<P>>,
  options?: { ssr?: boolean; loading?: () => ReactNode },
): ComponentType<P> {
  const Lazy = lazy(async () => ({ default: await loader() }));
  return function Dynamic(props: ComponentProps<ComponentType<P>>) {
    return (
      <Suspense fallback={options?.loading?.() ?? null}>
        <Lazy {...props} />
      </Suspense>
    );
  };
}
