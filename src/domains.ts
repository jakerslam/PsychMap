import { z } from "zod";
export const domains = ["identity","values","motivations","goals","preferences","personality","cognition","decision_making","behavior","communication","beliefs","social_relationships","experiences","competencies","environment","current_state","uncertainty"] as const;
export const domain = z.enum(domains);
