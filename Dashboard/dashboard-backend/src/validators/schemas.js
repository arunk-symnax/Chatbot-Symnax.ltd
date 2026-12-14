import { z } from 'zod';

export const holderSchema = z.object({
  username: z.string().trim().min(2).max(120),
  employeeId: z.string().trim().min(2).max(40),
  laptopSerialNo: z.string().trim().min(3).max(80),
  laptopName: z.string().trim().max(120).optional().default('Company Laptop'),
  laptopModel: z.string().trim().max(120).optional().default(''),
  email: z.string().trim().email(),
  notifyHolder: z.boolean().optional().default(false)
});

export const bulkDeleteHoldersSchema = z.object({
  ids: z.array(z.number().int().positive()).min(1)
});

export const bulkImportHoldersSchema = z.object({
  holders: z
    .array(
      z.object({
        username: z.string().trim().min(2),
        employeeId: z.string().trim().min(2),
        laptopSerialNo: z.string().trim().min(3),
        laptopName: z.string().trim().optional().default('Company Laptop'),
        laptopModel: z.string().trim().optional().default(''),
        email: z.string().trim().email()
      })
    )
    .min(1)
    .max(500)
});

export const updateIssueStatusSchema = z.object({
  status: z.enum(['pending', 'completed'])
});

const ticketIdsSchema = z
  .array(z.number().int().positive())
  .min(1)
  .max(200)
  .refine((ids) => new Set(ids).size === ids.length, 'Ticket IDs must be unique');

export const bulkTicketStatusSchema = z.object({
  ticketIds: ticketIdsSchema,
  categoryCodes: z
    .array(z.string().trim().min(1).max(50))
    .min(1)
    .refine((codes) => new Set(codes.map((code) => code.toLowerCase())).size === codes.length, 'Category codes must be unique'),
  status: z.enum(['pending', 'completed'])
});

export const bulkDeleteTicketsSchema = z.object({
  ticketIds: ticketIdsSchema
});

export const ticketEmailSchema = z.object({
  template: z.enum(['working', 'resolved', 'custom']),
  customMessage: z.string().trim().max(2000).optional()
});

export const chatbotCreateTicketSchema = z.object({
  employeeId: z.string().trim().min(2).max(40),
  serialNo: z.string().trim().min(3).max(80),
  raisedByName: z.string().trim().min(1).max(120),
  phone: z.string().trim().max(30).nullable().optional(),
  brand: z.string().trim().max(80).nullable().optional(),
  model: z.string().trim().max(120).nullable().optional(),
  priority: z.enum(['low', 'medium', 'high']),
  issues: z
    .array(
      z.object({
        categoryCode: z.string().trim().min(1).max(50),
        description: z.string().trim().min(1).max(1500)
      })
    )
    .min(1),
  idempotencyKey: z.string().trim().min(4).max(120)
});

export const chatbotTicketLookupSchema = z.object({
  ticketNumber: z.string().trim().min(1).max(60),
  employeeId: z.string().trim().min(2).max(40),
  serial: z.string().trim().min(3).max(80)
});

export const chatbotTicketReraiseSchema = z.object({
  ticketNumber: z.string().trim().min(1).max(60),
  employeeId: z.string().trim().min(2).max(40),
  serial: z.string().trim().min(3).max(80),
  issueIds: z
    .array(z.number().int().positive())
    .min(1)
    .max(20)
    .refine((ids) => new Set(ids).size === ids.length, 'Issue IDs must be unique'),
  reason: z.string().trim().min(5).max(500)
});

export const settingsUpdateSchema = z.object({
  company_name: z.string().trim().min(2).max(120).optional(),
  tagline: z.string().trim().max(200).optional(),
  corporate_address: z.string().trim().max(300).optional(),
  hq_address: z.string().trim().max(300).optional(),
  contact_phone: z.string().trim().max(40).optional(),
  website: z.string().trim().max(120).optional(),
  support_email: z.string().trim().email().optional(),
  working_hours: z.string().trim().max(120).optional(),
  timezone: z.string().trim().max(60).optional()
});

export const createItUserSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email(),
  password: z.string().min(8).max(120),
  role: z.enum(['admin', 'agent']).default('agent')
});

export const updateItUserSchema = z.object({
  role: z.enum(['admin', 'agent']).optional(),
  is_active: z.boolean().optional(),
  full_name: z.string().trim().min(2).max(120).optional()
});

export const categorySchema = z.object({
  code: z.string().trim().min(2).max(40).regex(/^[a-z0-9_-]+$/i),
  label: z.string().trim().min(2).max(80),
  sortOrder: z.number().int().min(0).optional().default(50)
});
