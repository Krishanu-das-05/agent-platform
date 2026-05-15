import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Brain, Loader2, Lightbulb, ArrowUpCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

interface SkillData {
  id: string;
  name: string;
  description: string;
  type: string;
  domain: string;
  use_count: number;
  created_by: string;
  is_active: boolean;
}

interface InsightData {
  id: string;
  title: string;
  summary: string;
  insight_type: string;
  domain: string;
  corroboration_count: number;
  evidence_strength: string;
  verification_status: string;
}

type Tab = "skills" | "insights";

export function SkillsView() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>("skills");

  const { data: skills = [], isLoading: skillsLoading } = useQuery<SkillData[]>({
    queryKey: ["/api/memory/skills"],
    queryFn: async () => {
      const res = await fetch("/api/memory/skills");
      if (!res.ok) return [];
      return res.json();
    },
  });

  const { data: insights = [], isLoading: insightsLoading } = useQuery<InsightData[]>({
    queryKey: ["/api/memory/insights"],
    queryFn: async () => {
      const res = await fetch("/api/memory/insights");
      if (!res.ok) return [];
      return res.json();
    },
  });

  const promoteMutation = useMutation({
    mutationFn: async (insightId: string) => {
      const res = await fetch(`/api/memory/skills/promote/${insightId}`, { method: "POST" });
      if (!res.ok) throw new Error("Promotion failed");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/memory/skills"] });
      queryClient.invalidateQueries({ queryKey: ["/api/memory/insights"] });
    },
  });

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center justify-between px-6 py-4 border-b border-border shrink-0">
        <div>
          <h2 className="font-semibold text-lg">Skills & Insights</h2>
          <p className="text-xs text-muted-foreground">
            Knowledge the agents have learned and can apply
          </p>
        </div>
      </div>

      <div className="flex gap-1 px-6 pt-3">
        <Button
          variant={tab === "skills" ? "default" : "ghost"}
          size="sm"
          className="gap-1.5 h-7 text-xs"
          onClick={() => setTab("skills")}
        >
          <Brain className="h-3 w-3" />
          Skills ({skills.length})
        </Button>
        <Button
          variant={tab === "insights" ? "default" : "ghost"}
          size="sm"
          className="gap-1.5 h-7 text-xs"
          onClick={() => setTab("insights")}
        >
          <Lightbulb className="h-3 w-3" />
          Insights ({insights.length})
        </Button>
      </div>

      <div className="flex-1 overflow-y-auto p-6">
        {tab === "skills" && (
          skillsLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : skills.length === 0 ? (
            <div className="flex items-center justify-center h-64">
              <div className="text-center space-y-2">
                <Brain className="h-8 w-8 text-muted-foreground mx-auto" />
                <p className="text-sm text-muted-foreground">No skills loaded yet</p>
              </div>
            </div>
          ) : (
            <div className="max-w-2xl mx-auto space-y-3">
              {skills.map((skill) => (
                <div
                  key={skill.id}
                  className="p-4 rounded-lg border border-border bg-card space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="font-medium text-sm">{skill.name}</h4>
                    <Badge variant="outline" className="text-[10px] shrink-0">
                      {skill.created_by}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">{skill.description}</p>
                  <div className="flex items-center gap-2">
                    <Badge variant="secondary" className="text-[10px]">{skill.domain}</Badge>
                    <span className="text-[10px] text-muted-foreground">
                      Used {skill.use_count} time{skill.use_count !== 1 ? "s" : ""}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )
        )}

        {tab === "insights" && (
          insightsLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : insights.length === 0 ? (
            <div className="flex items-center justify-center h-64">
              <div className="text-center space-y-2">
                <Lightbulb className="h-8 w-8 text-muted-foreground mx-auto" />
                <p className="text-sm text-muted-foreground">No insights discovered yet</p>
              </div>
            </div>
          ) : (
            <div className="max-w-2xl mx-auto space-y-3">
              {insights.map((insight) => (
                <div
                  key={insight.id}
                  className="p-4 rounded-lg border border-border bg-card space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="font-medium text-sm">{insight.title}</h4>
                    {insight.verification_status === "promoted" ? (
                      <Badge className="text-[10px] bg-green-500/10 text-green-600 border-green-500/20">
                        Promoted to skill
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="text-[10px]">
                        {insight.verification_status}
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {insight.summary.length > 120
                      ? insight.summary.substring(0, 120) + "..."
                      : insight.summary}
                  </p>
                  <div className="flex items-center gap-2">
                    <Badge variant="secondary" className="text-[10px]">{insight.domain}</Badge>
                    <span className="text-[10px] text-muted-foreground">
                      Seen {insight.corroboration_count} time{insight.corroboration_count !== 1 ? "s" : ""}
                    </span>
                    <div className="flex items-center gap-1 ml-auto">
                      <div className="w-16 h-1.5 bg-muted rounded-full overflow-hidden">
                        <div
                          className={cn(
                            "h-full rounded-full",
                            insight.evidence_strength === "strong" ? "bg-green-500 w-full" :
                            insight.evidence_strength === "moderate" ? "bg-amber-500 w-2/3" :
                            "bg-muted-foreground w-1/3"
                          )}
                        />
                      </div>
                      <span className="text-[10px] text-muted-foreground">{insight.evidence_strength}</span>
                    </div>
                  </div>
                  {insight.verification_status !== "promoted" && insight.corroboration_count >= 2 && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-6 text-[10px] gap-1 mt-1"
                      disabled={promoteMutation.isPending}
                      onClick={() => promoteMutation.mutate(insight.id)}
                    >
                      <ArrowUpCircle className="h-3 w-3" />
                      Promote to Skill
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )
        )}
      </div>
    </div>
  );
}
