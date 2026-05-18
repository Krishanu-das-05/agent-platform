import { useState, useCallback, useRef } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  useNodesState,
  useEdgesState,
  addEdge,
  type Node,
  type Edge,
  type Connection,
  type NodeTypes,
  BackgroundVariant,
  Panel,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  ArrowLeft, Save, Sparkles, Zap, Bot, Wrench, Bell, GitBranch, BookOpen,
  Clock, TrendingDown, Play, Upload, Network, BarChart2, AlertTriangle,
  Microscope, Database, Search, LineChart, Table, Activity, Globe, Plug,
  LayoutDashboard, Brain, FileText, Target, FileUp, FileSearch, X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { CanvasNode } from "./canvas-node";
import { NodeConfigPanel } from "./node-config-panel";

export interface CanvasNodeData {
  label: string;
  nodeCategory: string;
  nodeSubtype: string;
  config: Record<string, unknown>;
}

export interface CanvasWorkflowData {
  nodes: Array<{ id: string; type: string; position: { x: number; y: number }; data: CanvasNodeData }>;
  edges: Array<{ id: string; source: string; target: string; sourceHandle?: string; targetHandle?: string }>;
  viewport: { x: number; y: number; zoom: number };
}

interface WorkflowCanvasProps {
  workflowName: string;
  isActive: boolean;
  initialCanvas?: CanvasWorkflowData | null;
  onSave: (name: string, isActive: boolean, canvas: CanvasWorkflowData) => void;
  onBack: () => void;
}

const NODE_CATEGORIES = [
  { id: "trigger", label: "Triggers", icon: Zap, color: "border-emerald-500/60" },
  { id: "agent", label: "Agents", icon: Bot, color: "border-blue-500/60" },
  { id: "tool", label: "Tools", icon: Wrench, color: "border-violet-500/60" },
  { id: "action", label: "Actions", icon: Bell, color: "border-orange-500/60" },
  { id: "condition", label: "Conditions", icon: GitBranch, color: "border-yellow-500/60" },
  { id: "skill", label: "Skills", icon: BookOpen, color: "border-zinc-500/60" },
] as const;

const NODE_SUBTYPES: Record<string, Array<{ id: string; label: string; icon: typeof Clock }>> = {
  trigger: [
    { id: "schedule_trigger", label: "Schedule", icon: Clock },
    { id: "threshold_trigger", label: "Threshold", icon: TrendingDown },
    { id: "manual_trigger", label: "Manual", icon: Play },
    { id: "upload_trigger", label: "Document Upload", icon: Upload },
  ],
  agent: [
    { id: "orchestrator", label: "Orchestrator", icon: Network },
    { id: "kpi_analyst", label: "KPI Analyst", icon: BarChart2 },
    { id: "downtime_analyst", label: "Downtime Analyst", icon: AlertTriangle },
    { id: "mrs_analyst", label: "MRS/Quality", icon: Microscope },
    { id: "custom_agent", label: "Custom Agent", icon: Bot },
  ],
  tool: [
    { id: "sql_query", label: "SQL Query", icon: Database },
    { id: "rag_search", label: "RAG Search", icon: Search },
    { id: "generate_chart", label: "Generate Chart", icon: LineChart },
    { id: "generate_table", label: "Generate Table", icon: Table },
    { id: "detect_anomaly", label: "Detect Anomaly", icon: Activity },
    { id: "api_fetch", label: "API Fetch", icon: Globe },
    { id: "mcp_call", label: "MCP Call", icon: Plug },
  ],
  action: [
    { id: "send_notification", label: "Send Notification", icon: Bell },
    { id: "create_widget", label: "Create Widget", icon: LayoutDashboard },
    { id: "save_skill", label: "Save to Skill", icon: Brain },
    { id: "create_report", label: "Create Report", icon: FileText },
  ],
  condition: [
    { id: "if_else", label: "If/Else", icon: GitBranch },
    { id: "threshold_check", label: "Threshold Check", icon: Target },
  ],
  skill: [
    { id: "inject_skill", label: "Inject Skill", icon: BookOpen },
    { id: "upload_document", label: "Upload Document", icon: FileUp },
    { id: "rag_context", label: "RAG Context", icon: FileSearch },
  ],
};

const nodeTypes: NodeTypes = { canvasNode: CanvasNode };

let nodeIdCounter = 0;

export function WorkflowCanvas({ workflowName, isActive, initialCanvas, onSave, onBack }: WorkflowCanvasProps) {
  const [name, setName] = useState(workflowName || "Untitled Workflow");
  const [active, setActive] = useState(isActive);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const reactFlowWrapper = useRef<HTMLDivElement>(null);

  const initialNodes: Node[] = initialCanvas?.nodes.map((n) => ({
    id: n.id,
    type: "canvasNode",
    position: n.position,
    data: n.data,
  })) ?? [];

  const initialEdges: Edge[] = initialCanvas?.edges.map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    sourceHandle: e.sourceHandle,
    targetHandle: e.targetHandle,
    animated: true,
    style: { stroke: "hsl(var(--border))", strokeWidth: 2 },
  })) ?? [];

  const [nodes, setNodes, onNodesChange] = useNodesState(initialNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges);

  const onConnect = useCallback(
    (params: Connection) => {
      setEdges((eds) => addEdge({ ...params, animated: true, style: { stroke: "hsl(var(--border))", strokeWidth: 2 } }, eds));
    },
    [setEdges]
  );

  const addNode = useCallback((category: string, subtype: { id: string; label: string }) => {
    const id = `node_${++nodeIdCounter}_${Date.now()}`;
    const newNode: Node = {
      id,
      type: "canvasNode",
      position: { x: 250 + Math.random() * 200, y: 150 + Math.random() * 200 },
      data: {
        label: subtype.label,
        nodeCategory: category,
        nodeSubtype: subtype.id,
        config: {},
      } satisfies CanvasNodeData,
    };
    setNodes((nds) => [...nds, newNode]);
  }, [setNodes]);

  const handleNodeClick = useCallback((_: React.MouseEvent, node: Node) => {
    setSelectedNodeId(node.id);
  }, []);

  const handlePaneClick = useCallback(() => {
    setSelectedNodeId(null);
  }, []);

  const handleNodeConfigChange = useCallback((nodeId: string, data: Partial<CanvasNodeData>) => {
    setNodes((nds) => nds.map((n) => n.id === nodeId ? { ...n, data: { ...n.data, ...data } } : n));
  }, [setNodes]);

  const handleSave = useCallback(() => {
    const canvas: CanvasWorkflowData = {
      nodes: nodes.map((n) => ({
        id: n.id,
        type: (n.data as CanvasNodeData).nodeSubtype,
        position: n.position,
        data: n.data as CanvasNodeData,
      })),
      edges: edges.map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        sourceHandle: e.sourceHandle ?? undefined,
        targetHandle: e.targetHandle ?? undefined,
      })),
      viewport: { x: 0, y: 0, zoom: 1 },
    };
    onSave(name, active, canvas);
  }, [nodes, edges, name, active, onSave]);

  const selectedNode = nodes.find((n) => n.id === selectedNodeId);

  return (
    <div className="h-full flex flex-col bg-[#09090b]">
      {/* Toolbar */}
      <div className="shrink-0 flex items-center justify-between px-4 py-2 border-b border-border bg-card">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={onBack} className="gap-1.5">
            <ArrowLeft className="h-3.5 w-3.5" />
            Back
          </Button>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="bg-transparent border-none text-sm font-medium focus:outline-none focus:ring-0 w-48"
          />
          <Badge variant={active ? "default" : "secondary"} className="text-[10px]">
            {active ? "Active" : "Draft"}
          </Badge>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 mr-2">
            <span className="text-[10px] text-muted-foreground">Active</span>
            <Switch checked={active} onCheckedChange={setActive} className="scale-75" />
          </div>
          <Button size="sm" variant="outline" className="gap-1.5 text-xs">
            <Sparkles className="h-3 w-3" />
            Compile
          </Button>
          <Button size="sm" className="gap-1.5 text-xs" onClick={handleSave}>
            <Save className="h-3 w-3" />
            Save
          </Button>
        </div>
      </div>

      <div className="flex-1 flex overflow-hidden">
        {/* Node Palette */}
        <div className="w-12 shrink-0 border-r border-border bg-card flex flex-col items-center py-2 gap-1">
          {NODE_CATEGORIES.map((cat) => (
            <NodePaletteButton key={cat.id} category={cat} onAddNode={addNode} />
          ))}
        </div>

        {/* Canvas */}
        <div className="flex-1" ref={reactFlowWrapper}>
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onNodeClick={handleNodeClick}
            onPaneClick={handlePaneClick}
            nodeTypes={nodeTypes}
            fitView
            deleteKeyCode="Delete"
            multiSelectionKeyCode="Shift"
            proOptions={{ hideAttribution: true }}
          >
            <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="hsl(240 4% 16%)" />
            <Controls className="!bg-card !border-border" />
            <MiniMap
              className="!bg-zinc-900 !border-border"
              nodeColor="#3f3f46"
              maskColor="rgba(0,0,0,0.7)"
            />
            {nodes.length === 0 && (
              <Panel position="top-center">
                <div className="text-center mt-32 text-muted-foreground">
                  <p className="text-sm">Click a node type from the palette to get started</p>
                  <p className="text-xs mt-1">Connect nodes by dragging from port to port</p>
                </div>
              </Panel>
            )}
          </ReactFlow>
        </div>

        {/* Config Panel */}
        {selectedNode && (
          <div className="w-[300px] shrink-0 border-l border-border bg-card overflow-y-auto">
            <div className="flex items-center justify-between px-3 py-2 border-b border-border">
              <span className="text-xs font-medium">{(selectedNode.data as CanvasNodeData).label}</span>
              <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setSelectedNodeId(null)}>
                <X className="h-3 w-3" />
              </Button>
            </div>
            <NodeConfigPanel
              nodeId={selectedNode.id}
              data={selectedNode.data as CanvasNodeData}
              onChange={(data) => handleNodeConfigChange(selectedNode.id, data)}
            />
          </div>
        )}
      </div>
    </div>
  );
}

function NodePaletteButton({
  category,
  onAddNode,
}: {
  category: typeof NODE_CATEGORIES[number];
  onAddNode: (cat: string, subtype: { id: string; label: string }) => void;
}) {
  const Icon = category.icon;
  const subtypes = NODE_SUBTYPES[category.id] || [];

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          className="w-9 h-9 rounded-md flex items-center justify-center hover:bg-muted transition-colors"
          title={category.label}
        >
          <Icon className="h-4 w-4 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent side="right" align="start" className="w-44 p-1">
        <p className="text-[10px] font-medium text-muted-foreground px-2 py-1">{category.label}</p>
        {subtypes.map((st) => {
          const StIcon = st.icon;
          return (
            <button
              key={st.id}
              className="w-full flex items-center gap-2 px-2 py-1.5 rounded text-xs hover:bg-muted transition-colors"
              onClick={() => onAddNode(category.id, st)}
            >
              <StIcon className="h-3.5 w-3.5 text-muted-foreground" />
              {st.label}
            </button>
          );
        })}
      </PopoverContent>
    </Popover>
  );
}
