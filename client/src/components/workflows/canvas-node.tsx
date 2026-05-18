import { memo } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import { cn } from "@/lib/utils";
import {
  Zap, Bot, Wrench, Bell, GitBranch, BookOpen,
} from "lucide-react";
import type { CanvasNodeData } from "./workflow-canvas";

const CATEGORY_STYLES: Record<string, { border: string; icon: typeof Zap }> = {
  trigger: { border: "border-emerald-500/60", icon: Zap },
  agent: { border: "border-blue-500/60", icon: Bot },
  tool: { border: "border-violet-500/60", icon: Wrench },
  action: { border: "border-orange-500/60", icon: Bell },
  condition: { border: "border-yellow-500/60", icon: GitBranch },
  skill: { border: "border-zinc-500/60", icon: BookOpen },
};

function CanvasNodeComponent({ data, selected }: NodeProps) {
  const nodeData = data as unknown as CanvasNodeData;
  const style = CATEGORY_STYLES[nodeData.nodeCategory] || CATEGORY_STYLES.tool;
  const Icon = style.icon;

  return (
    <div
      className={cn(
        "bg-zinc-900 rounded-lg border min-w-[160px] shadow-md",
        style.border,
        selected && "ring-2 ring-white/20"
      )}
    >
      <div className="flex items-center gap-1.5 px-3 py-1.5 border-b border-border/30">
        <Icon className="h-3 w-3 text-muted-foreground" />
        <span className="text-[10px] text-muted-foreground uppercase tracking-wide">
          {nodeData.nodeCategory}
        </span>
      </div>
      <div className="px-3 py-2">
        <span className="text-xs font-medium text-foreground">{nodeData.label}</span>
      </div>

      <Handle
        type="target"
        position={Position.Left}
        className="!w-2.5 !h-2.5 !bg-zinc-600 !border-zinc-500"
      />
      <Handle
        type="source"
        position={Position.Right}
        className="!w-2.5 !h-2.5 !bg-zinc-600 !border-zinc-500"
      />
    </div>
  );
}

export const CanvasNode = memo(CanvasNodeComponent);
