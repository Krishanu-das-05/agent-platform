import { useQuery } from "@tanstack/react-query";
import type { CanvasNodeData } from "./workflow-canvas";

interface NodeConfigPanelProps {
  nodeId: string;
  data: CanvasNodeData;
  onChange: (data: Partial<CanvasNodeData>) => void;
}

export function NodeConfigPanel({ nodeId, data, onChange }: NodeConfigPanelProps) {
  const updateConfig = (key: string, value: unknown) => {
    onChange({ config: { ...data.config, [key]: value } });
  };

  return (
    <div className="p-3 space-y-3">
      <Field label="Label">
        <input
          value={data.label}
          onChange={(e) => onChange({ label: e.target.value })}
          className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
        />
      </Field>

      {data.nodeCategory === "trigger" && <TriggerConfig data={data} updateConfig={updateConfig} />}
      {data.nodeCategory === "agent" && <AgentConfig data={data} updateConfig={updateConfig} />}
      {data.nodeCategory === "tool" && <ToolConfig data={data} updateConfig={updateConfig} />}
      {data.nodeCategory === "action" && <ActionConfig data={data} updateConfig={updateConfig} />}
      {data.nodeCategory === "condition" && <ConditionConfig data={data} updateConfig={updateConfig} />}
    </div>
  );
}

function TriggerConfig({ data, updateConfig }: { data: CanvasNodeData; updateConfig: (k: string, v: unknown) => void }) {
  if (data.nodeSubtype === "schedule_trigger") {
    return (
      <>
        <Field label="Cron expression">
          <input
            value={(data.config.cron as string) || ""}
            onChange={(e) => updateConfig("cron", e.target.value)}
            placeholder="0 6 * * MON"
            className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-primary"
          />
        </Field>
        <Field label="Timezone">
          <select
            value={(data.config.timezone as string) || "Europe/Berlin"}
            onChange={(e) => updateConfig("timezone", e.target.value)}
            className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs focus:outline-none"
          >
            <option value="Europe/Berlin">Europe/Berlin</option>
            <option value="UTC">UTC</option>
            <option value="America/New_York">America/New_York</option>
          </select>
        </Field>
      </>
    );
  }

  if (data.nodeSubtype === "threshold_trigger") {
    return (
      <>
        <Field label="Metric name">
          <input
            value={(data.config.metric as string) || ""}
            onChange={(e) => updateConfig("metric", e.target.value)}
            placeholder="oee"
            className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
          />
        </Field>
        <Field label="SQL to fetch metric">
          <textarea
            value={(data.config.sql as string) || ""}
            onChange={(e) => updateConfig("sql", e.target.value)}
            rows={3}
            placeholder="SELECT AVG(oee) FROM kpi_shift_indicators WHERE..."
            className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs font-mono resize-none focus:outline-none focus:ring-1 focus:ring-primary"
          />
        </Field>
        <div className="flex gap-2">
          <Field label="Operator">
            <select
              value={(data.config.operator as string) || ">"}
              onChange={(e) => updateConfig("operator", e.target.value)}
              className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs focus:outline-none"
            >
              {[">", "<", ">=", "<=", "==", "!="].map((op) => (
                <option key={op} value={op}>{op}</option>
              ))}
            </select>
          </Field>
          <Field label="Value">
            <input
              type="number"
              value={(data.config.threshold as number) ?? ""}
              onChange={(e) => updateConfig("threshold", parseFloat(e.target.value))}
              className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </Field>
        </div>
        <Field label="Cooldown (minutes)">
          <input
            type="number"
            value={(data.config.cooldown as number) ?? 60}
            onChange={(e) => updateConfig("cooldown", parseInt(e.target.value))}
            className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
          />
        </Field>
      </>
    );
  }

  return <p className="text-[10px] text-muted-foreground">No configuration needed.</p>;
}

function AgentConfig({ data, updateConfig }: { data: CanvasNodeData; updateConfig: (k: string, v: unknown) => void }) {
  const { data: skills = [] } = useQuery<Array<{ id: string; name: string }>>({
    queryKey: ["/api/memory/skills"],
    queryFn: async () => {
      const res = await fetch("/api/memory/skills");
      return res.ok ? res.json() : [];
    },
  });

  return (
    <>
      <Field label="Model">
        <select
          value={(data.config.model as string) || "gpt-5.4"}
          onChange={(e) => updateConfig("model", e.target.value)}
          className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs focus:outline-none"
        >
          <option value="gpt-5.4">gpt-5.4</option>
          <option value="gpt-4.1">gpt-4.1</option>
        </select>
      </Field>
      <Field label="Max iterations">
        <input
          type="number"
          min={1}
          max={20}
          value={(data.config.maxIterations as number) ?? 8}
          onChange={(e) => updateConfig("maxIterations", parseInt(e.target.value))}
          className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
        />
      </Field>
      <Field label="Goal template">
        <textarea
          value={(data.config.goal as string) || ""}
          onChange={(e) => updateConfig("goal", e.target.value)}
          rows={3}
          placeholder="Investigate {{trigger_context}}..."
          className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs resize-none focus:outline-none focus:ring-1 focus:ring-primary"
        />
      </Field>
      <Field label="Tools enabled">
        <div className="space-y-1">
          {["SQL queries", "Generate chart", "Generate table", "RAG search", "API fetch"].map((tool) => (
            <label key={tool} className="flex items-center gap-2 text-[10px]">
              <input
                type="checkbox"
                checked={((data.config.tools as string[]) || ["SQL queries", "Generate chart", "Generate table"]).includes(tool)}
                onChange={(e) => {
                  const current = (data.config.tools as string[]) || ["SQL queries", "Generate chart", "Generate table"];
                  updateConfig("tools", e.target.checked ? [...current, tool] : current.filter((t) => t !== tool));
                }}
                className="rounded border-border"
              />
              {tool}
            </label>
          ))}
        </div>
      </Field>
      {skills.length > 0 && (
        <Field label="Skills">
          <select
            multiple
            value={(data.config.skills as string[]) || []}
            onChange={(e) => updateConfig("skills", Array.from(e.target.selectedOptions, (o) => o.value))}
            className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs focus:outline-none h-16"
          >
            {skills.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </Field>
      )}
      <Field label="Custom instructions">
        <textarea
          value={(data.config.instructions as string) || ""}
          onChange={(e) => updateConfig("instructions", e.target.value)}
          rows={2}
          className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs resize-none focus:outline-none focus:ring-1 focus:ring-primary"
        />
      </Field>
    </>
  );
}

function ToolConfig({ data, updateConfig }: { data: CanvasNodeData; updateConfig: (k: string, v: unknown) => void }) {
  const { data: connectors = [] } = useQuery<Array<{ id: string; name: string; type: string }>>({
    queryKey: ["/api/connectors"],
    queryFn: async () => {
      const res = await fetch("/api/connectors");
      return res.ok ? res.json() : [];
    },
  });

  if (data.nodeSubtype === "sql_query") {
    return (
      <>
        <Field label="Connector">
          <select
            value={(data.config.connector as string) || ""}
            onChange={(e) => updateConfig("connector", e.target.value)}
            className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs focus:outline-none"
          >
            <option value="">Default</option>
            {connectors.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </Field>
        <Field label="Query">
          <textarea
            value={(data.config.query as string) || ""}
            onChange={(e) => updateConfig("query", e.target.value)}
            rows={6}
            placeholder="SELECT ..."
            className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs font-mono resize-none focus:outline-none focus:ring-1 focus:ring-primary"
          />
        </Field>
        <Field label="Output type">
          <select
            value={(data.config.output as string) || "table"}
            onChange={(e) => updateConfig("output", e.target.value)}
            className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs focus:outline-none"
          >
            <option value="table">Table</option>
            <option value="single_value">Single Value</option>
            <option value="time_series">Time Series</option>
          </select>
        </Field>
      </>
    );
  }

  if (data.nodeSubtype === "generate_chart") {
    return (
      <>
        <Field label="Chart type">
          <select
            value={(data.config.chartType as string) || "line"}
            onChange={(e) => updateConfig("chartType", e.target.value)}
            className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs focus:outline-none"
          >
            {["line", "bar", "scatter", "pie", "heatmap"].map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </Field>
        <Field label="Title">
          <input
            value={(data.config.title as string) || ""}
            onChange={(e) => updateConfig("title", e.target.value)}
            className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
          />
        </Field>
        <Field label="X axis column">
          <input
            value={(data.config.xAxis as string) || ""}
            onChange={(e) => updateConfig("xAxis", e.target.value)}
            className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
          />
        </Field>
        <Field label="Y axis column">
          <input
            value={(data.config.yAxis as string) || ""}
            onChange={(e) => updateConfig("yAxis", e.target.value)}
            className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
          />
        </Field>
      </>
    );
  }

  if (data.nodeSubtype === "mcp_call") {
    const mcpConnectors = connectors.filter((c) => c.type === "mcp");
    return (
      <>
        <Field label="MCP Server">
          <select
            value={(data.config.server as string) || ""}
            onChange={(e) => updateConfig("server", e.target.value)}
            className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs focus:outline-none"
          >
            <option value="">Select...</option>
            {mcpConnectors.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </Field>
        <Field label="Tool name">
          <input
            value={(data.config.toolName as string) || ""}
            onChange={(e) => updateConfig("toolName", e.target.value)}
            className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
          />
        </Field>
        <Field label="Arguments (JSON)">
          <textarea
            value={(data.config.args as string) || "{}"}
            onChange={(e) => updateConfig("args", e.target.value)}
            rows={3}
            className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs font-mono resize-none focus:outline-none focus:ring-1 focus:ring-primary"
          />
        </Field>
      </>
    );
  }

  return <p className="text-[10px] text-muted-foreground">Configure this tool's parameters.</p>;
}

function ActionConfig({ data, updateConfig }: { data: CanvasNodeData; updateConfig: (k: string, v: unknown) => void }) {
  if (data.nodeSubtype === "send_notification") {
    return (
      <>
        <Field label="Channel">
          <select
            value={(data.config.channel as string) || "in-app"}
            onChange={(e) => updateConfig("channel", e.target.value)}
            className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs focus:outline-none"
          >
            <option value="in-app">In-App</option>
            <option value="webhook">Webhook</option>
            <option value="email">Email</option>
          </select>
        </Field>
        <Field label="Title">
          <input
            value={(data.config.title as string) || ""}
            onChange={(e) => updateConfig("title", e.target.value)}
            placeholder="{{metric}} alert: {{value}}"
            className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
          />
        </Field>
        <Field label="Body">
          <textarea
            value={(data.config.body as string) || ""}
            onChange={(e) => updateConfig("body", e.target.value)}
            rows={3}
            className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs resize-none focus:outline-none focus:ring-1 focus:ring-primary"
          />
        </Field>
        {(data.config.channel as string) === "webhook" && (
          <Field label="Webhook URL">
            <input
              value={(data.config.webhookUrl as string) || ""}
              onChange={(e) => updateConfig("webhookUrl", e.target.value)}
              placeholder="https://..."
              className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </Field>
        )}
      </>
    );
  }

  return <p className="text-[10px] text-muted-foreground">Configure action parameters.</p>;
}

function ConditionConfig({ data, updateConfig }: { data: CanvasNodeData; updateConfig: (k: string, v: unknown) => void }) {
  return (
    <>
      <Field label="Condition expression">
        <textarea
          value={(data.config.expression as string) || ""}
          onChange={(e) => updateConfig("expression", e.target.value)}
          rows={2}
          placeholder="{{value}} > 85"
          className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs font-mono resize-none focus:outline-none focus:ring-1 focus:ring-primary"
        />
      </Field>
    </>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <label className="text-[10px] font-medium text-muted-foreground">{label}</label>
      {children}
    </div>
  );
}
