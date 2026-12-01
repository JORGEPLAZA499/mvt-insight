import { z } from "zod";

export const billingSchema=z.object({
  email:z.string().trim().email().max(254),name:z.string().trim().min(1).max(120),
  address:z.string().trim().min(1).max(180),city:z.string().trim().min(1).max(100),
  postal:z.string().trim().max(20),country:z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/),
  customerType:z.enum(["individual","business"]),taxId:z.string().trim().max(40)
});
export type InvoiceBilling=z.infer<typeof billingSchema>;
