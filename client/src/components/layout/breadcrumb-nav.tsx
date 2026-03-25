import { ChevronRight, Home } from "lucide-react";
import { Link } from "wouter";

interface BreadcrumbItem {
  label: string;
  href?: string;
}

interface BreadcrumbNavProps {
  items: BreadcrumbItem[];
}

export function BreadcrumbNav({ items }: BreadcrumbNavProps) {
  return (
    <nav className="flex items-center gap-2 text-sm" data-testid="nav-breadcrumb">
      <Link 
        href="/"
        className="flex items-center text-muted-foreground hover:text-foreground transition-colors" 
        data-testid="link-home"
      >
        <Home className="h-4 w-4" />
      </Link>
      {items.map((item, index) => (
        <div key={index} className="flex items-center gap-2">
          <ChevronRight className="h-4 w-4 text-muted-foreground/60" />
          {item.href ? (
            <Link 
              href={item.href}
              className="text-muted-foreground hover:text-foreground transition-colors"
              data-testid={`link-breadcrumb-${index}`}
            >
              {item.label}
            </Link>
          ) : (
            <span className="text-foreground font-medium" data-testid={`text-breadcrumb-${index}`}>
              {item.label}
            </span>
          )}
        </div>
      ))}
    </nav>
  );
}
