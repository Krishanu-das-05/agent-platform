import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  X, Plus, Pencil, Trash2, ChevronDown, ChevronRight,
  BookOpen, Loader2, Save,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { getUserId } from "@/lib/copilot-utils";

interface SystemSkill {
  name: string;
  description: string;
  domain: string;
  version: number;
}

interface UserSkill {
  id: number;
  name: string;
  description: string;
  content: string;
  created_at: string;
  updated_at: string;
}

type Tab = "system" | "user";

export function SkillsPanel({ onClose }: { onClose: () => void }) {
  const [activeTab, setActiveTab] = useState<Tab>("system");
  const [expandedSkill, setExpandedSkill] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [formName, setFormName] = useState("");
  const [formDesc, setFormDesc] = useState("");
  const [formContent, setFormContent] = useState("");

  const systemSkills = useQuery<{ skills: SystemSkill[] }>({
    queryKey: ["/api/deep-agent/skills/system"],
  });

  const userSkills = useQuery<{ skills: UserSkill[] }>({
    queryKey: ["/api/deep-agent/skills/user"],
    queryFn: async () => {
      const res = await fetch("/api/deep-agent/skills/user", {
        headers: { "x-user-id": getUserId() },
      });
      if (!res.ok) throw new Error(`${res.status}: ${await res.text()}`);
      return res.json();
    },
  });

  const createSkill = useMutation({
    mutationFn: async (data: { name: string; description: string; content: string }) => {
      const res = await fetch("/api/deep-agent/skills/user", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-user-id": getUserId() },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error(`${res.status}: ${await res.text()}`);
      return res;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/deep-agent/skills/user"] });
      setShowAddForm(false);
      resetForm();
    },
  });

  const updateSkill = useMutation({
    mutationFn: async ({ id, ...data }: { id: number; name: string; description: string; content: string }) => {
      const res = await fetch(`/api/deep-agent/skills/user/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", "x-user-id": getUserId() },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error(`${res.status}: ${await res.text()}`);
      return res;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/deep-agent/skills/user"] });
      setEditingId(null);
      resetForm();
    },
  });

  const deleteSkill = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/deep-agent/skills/user/${id}`, {
        method: "DELETE",
        headers: { "x-user-id": getUserId() },
      });
      if (!res.ok) throw new Error(`${res.status}: ${await res.text()}`);
      return res;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/deep-agent/skills/user"] });
    },
  });

  const resetForm = () => {
    setFormName("");
    setFormDesc("");
    setFormContent("");
  };

  const startEdit = (skill: UserSkill) => {
    setEditingId(skill.id);
    setFormName(skill.name);
    setFormDesc(skill.description);
    setFormContent(skill.content || "");
    setShowAddForm(false);
  };

  const handleSubmit = () => {
    if (!formName.trim() || !formContent.trim()) return;
    if (editingId !== null) {
      updateSkill.mutate({ id: editingId, name: formName, description: formDesc, content: formContent });
    } else {
      createSkill.mutate({ name: formName, description: formDesc, content: formContent });
    }
  };

  const isPending = createSkill.isPending || updateSkill.isPending;

  return (
    <div className="flex flex-col h-full" data-testid="skills-panel">
      <div className="flex items-center justify-between px-4 py-2 border-b">
        <div className="flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-violet-400" />
          <span className="text-xs font-semibold">Skills</span>
        </div>
        <Button variant="ghost" size="icon" onClick={onClose} data-testid="button-skills-close" className="h-7 w-7">
          <X className="h-3.5 w-3.5" />
        </Button>
      </div>

      <div className="flex border-b">
        <button
          className={cn("flex-1 px-3 py-1.5 text-xs font-medium border-b-2 transition-colors", activeTab === "system" ? "border-violet-400 text-violet-400" : "border-transparent text-muted-foreground hover:text-foreground")}
          onClick={() => setActiveTab("system")}
          data-testid="tab-system-skills"
        >
          System
        </button>
        <button
          className={cn("flex-1 px-3 py-1.5 text-xs font-medium border-b-2 transition-colors", activeTab === "user" ? "border-violet-400 text-violet-400" : "border-transparent text-muted-foreground hover:text-foreground")}
          onClick={() => setActiveTab("user")}
          data-testid="tab-user-skills"
        >
          Your Skills
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {activeTab === "system" && (
          <>
            {systemSkills.isLoading && (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
              </div>
            )}
            {systemSkills.data?.skills.map((skill) => (
              <div key={skill.name} className="rounded-md border border-border/50" data-testid={`system-skill-${skill.name}`}>
                <button
                  className="w-full flex items-center gap-2 px-3 py-2 text-left"
                  onClick={() => setExpandedSkill(expandedSkill === skill.name ? null : skill.name)}
                >
                  {expandedSkill === skill.name ? <ChevronDown className="h-3 w-3 text-muted-foreground" /> : <ChevronRight className="h-3 w-3 text-muted-foreground" />}
                  <span className="text-xs font-medium flex-1">{skill.name}</span>
                  <Badge variant="outline" className="text-[10px] px-1.5 py-0">{skill.domain}</Badge>
                </button>
                {expandedSkill === skill.name && (
                  <div className="px-3 pb-2 border-t border-border/30">
                    <p className="text-[11px] text-muted-foreground mt-1.5 leading-relaxed">{skill.description}</p>
                  </div>
                )}
              </div>
            ))}
            {systemSkills.data?.skills.length === 0 && (
              <p className="text-xs text-muted-foreground text-center py-4">No system skills configured.</p>
            )}
          </>
        )}

        {activeTab === "user" && (
          <>
            {userSkills.isLoading && (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
              </div>
            )}
            {userSkills.data?.skills.map((skill) => (
              <div key={skill.id} className="rounded-md border border-border/50" data-testid={`user-skill-${skill.id}`}>
                {editingId === skill.id ? (
                  <div className="p-3 space-y-2">
                    <Input
                      value={formName}
                      onChange={(e) => setFormName(e.target.value)}
                      placeholder="Skill name"
                      className="text-xs h-8"
                      data-testid="input-edit-skill-name"
                    />
                    <Input
                      value={formDesc}
                      onChange={(e) => setFormDesc(e.target.value)}
                      placeholder="Description"
                      className="text-xs h-8"
                      data-testid="input-edit-skill-desc"
                    />
                    <Textarea
                      value={formContent}
                      onChange={(e) => setFormContent(e.target.value)}
                      placeholder="Skill content / instructions"
                      className="text-xs min-h-[80px]"
                      data-testid="input-edit-skill-content"
                    />
                    <div className="flex gap-1.5">
                      <Button size="sm" className="h-7 text-xs" onClick={handleSubmit} disabled={isPending} data-testid="button-save-edit-skill">
                        {isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3 mr-1" />}
                        Save
                      </Button>
                      <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => { setEditingId(null); resetForm(); }}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 px-3 py-2">
                    <span className="text-xs font-medium flex-1">{skill.name}</span>
                    <span className="text-[10px] text-muted-foreground">{skill.description}</span>
                    <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => startEdit(skill)} data-testid={`button-edit-skill-${skill.id}`}>
                      <Pencil className="h-3 w-3" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6 text-destructive hover:text-destructive"
                      onClick={() => { if (confirm(`Delete skill "${skill.name}"?`)) deleteSkill.mutate(skill.id); }}
                      data-testid={`button-delete-skill-${skill.id}`}
                    >
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  </div>
                )}
              </div>
            ))}
            {userSkills.data?.skills.length === 0 && !showAddForm && (
              <p className="text-xs text-muted-foreground text-center py-4">No custom skills yet.</p>
            )}

            {showAddForm ? (
              <div className="rounded-md border border-violet-400/30 bg-violet-500/5 p-3 space-y-2" data-testid="add-skill-form">
                <Input
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="Skill name"
                  className="text-xs h-8"
                  data-testid="input-new-skill-name"
                />
                <Input
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  placeholder="Description (optional)"
                  className="text-xs h-8"
                  data-testid="input-new-skill-desc"
                />
                <Textarea
                  value={formContent}
                  onChange={(e) => setFormContent(e.target.value)}
                  placeholder="Skill content / instructions for the agent"
                  className="text-xs min-h-[80px]"
                  data-testid="input-new-skill-content"
                />
                <div className="flex gap-1.5">
                  <Button size="sm" className="h-7 text-xs" onClick={handleSubmit} disabled={isPending || !formName.trim() || !formContent.trim()} data-testid="button-save-new-skill">
                    {isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3 mr-1" />}
                    Create
                  </Button>
                  <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => { setShowAddForm(false); resetForm(); }}>
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                variant="outline"
                size="sm"
                className="w-full h-8 text-xs"
                onClick={() => { setShowAddForm(true); setEditingId(null); resetForm(); }}
                data-testid="button-add-skill"
              >
                <Plus className="h-3 w-3 mr-1" />
                Add Skill
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
