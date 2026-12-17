import { pgTable, text, primaryKey, timestamp } from "drizzle-orm/pg-core";
export const subjects = pgTable("pm_subjects",{id:text("id").primaryKey()});
export const records = pgTable("pm_records",{
  subjectId:text("subject_id").notNull().references(()=>subjects.id),
  kind:text("kind").notNull(), id:text("id").notNull(), payload:text("payload").notNull()
}, t=>[primaryKey({columns:[t.subjectId,t.kind,t.id]})]);
export const links = pgTable("pm_links",{
  subjectId:text("subject_id").notNull(),fromKind:text("from_kind").notNull(),fromId:text("from_id").notNull(),
  toKind:text("to_kind").notNull(),toId:text("to_id").notNull()
}, t=>[primaryKey({columns:[t.subjectId,t.fromKind,t.fromId,t.toKind,t.toId]})]);
export const jobs = pgTable("pm_jobs",{
  subjectId:text("subject_id").notNull().references(()=>subjects.id),id:text("id").notNull(),
  status:text("status").notNull(),availableAt:timestamp("available_at",{withTimezone:true}).notNull().defaultNow()
},t=>[primaryKey({columns:[t.subjectId,t.id]})]);
