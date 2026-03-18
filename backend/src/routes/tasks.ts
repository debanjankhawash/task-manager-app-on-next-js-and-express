import { Router, Response } from 'express';
import { z } from 'zod';
import prisma from '../prismaClient';
import { authenticateToken, AuthRequest } from '../middleware/auth';

const router = Router();

router.use(authenticateToken);

const createTaskSchema = z.object({
    title: z.string().min(1),
    description: z.string().optional(),
});

const updateTaskSchema = z.object({
    title: z.string().min(1).optional(),
    description: z.string().optional(),
    status: z.enum(['OPEN', 'IN_PROGRESS', 'COMPLETED']).optional(),
});

router.post('/create', async (req: AuthRequest, res: Response) => {
    try {
        const validatedData = createTaskSchema.parse(req.body);
        const task = await prisma.task.create({
            data: {
                ...validatedData,
                userId: req.userId!,
            },
        });
        res.status(201).json(task);
    } catch (error) {
        if (error instanceof z.ZodError) {
            return res.status(400).json({ error: error.issues });
        }
        res.status(500).json({ error: 'Internal server error' });
    }
});

router.get('/list', async (req: AuthRequest, res: Response) => {
    try {
        const { page = '1', limit = '10', status, search } = req.query;
        const pageNumber = parseInt(page as string, 10);
        const limitNumber = parseInt(limit as string, 10);
        const skip = (pageNumber - 1) * limitNumber;

        const where: any = { userId: req.userId };
        if (status) {
            where.status = status;
        }
        if (search) {
            where.title = { contains: search as string };
        }

        const tasks = await prisma.task.findMany({
            where,
            skip,
            take: limitNumber,
            orderBy: { createdAt: 'desc' },
        });

        const total = await prisma.task.count({ where });

        res.json({
            data: tasks,
            meta: {
                total,
                page: pageNumber,
                limit: limitNumber,
                totalPages: Math.ceil(total / limitNumber),
            },
        });
    } catch (error) {
        res.status(500).json({ error: 'Internal server error' });
    }
});

router.get('/:id', async (req: AuthRequest, res: Response) => {
    try {
        const task = await prisma.task.findFirst({
            where: {
                id: parseInt(req.params.id as string, 10),
                userId: req.userId,
            },
        });

        if (!task) return res.status(404).json({ error: 'Task not found' });
        res.json(task);
    } catch (error) {
        res.status(500).json({ error: 'Internal server error' });
    }
});

router.patch('/update/:id', async (req: AuthRequest, res: Response) => {
    try {
        const validatedData = updateTaskSchema.parse(req.body);

        const task = await prisma.task.findFirst({
            where: {
                id: parseInt(req.params.id as string, 10),
                userId: req.userId,
            },
        });

        if (!task) return res.status(404).json({ error: 'Task not found' });

        const updatedTask = await prisma.task.update({
            where: { id: task.id },
            data: validatedData,
        });

        res.json(updatedTask);
    } catch (error) {
        if (error instanceof z.ZodError) {
            return res.status(400).json({ error: error.issues });
        }
        res.status(500).json({ error: 'Internal server error' });
    }
});

router.delete('/delete/:id', async (req: AuthRequest, res: Response) => {
    try {
        const task = await prisma.task.findFirst({
            where: {
                id: parseInt(req.params.id as string, 10),
                userId: req.userId,
            },
        });

        if (!task) return res.status(404).json({ error: 'Task not found' });

        await prisma.task.delete({ where: { id: task.id } });
        res.json({ message: 'Task deleted successfully' });
    } catch (error) {
        res.status(500).json({ error: 'Internal server error' });
    }
});

router.patch('/toggle/:id', async (req: AuthRequest, res: Response) => {
    try {
        const task = await prisma.task.findFirst({
            where: {
                id: parseInt(req.params.id as string, 10),
                userId: req.userId,
            },
        });

        if (!task) return res.status(404).json({ error: 'Task not found' });

        const newStatus = task.status === 'COMPLETED' ? 'OPEN' : 'COMPLETED';

        const updatedTask = await prisma.task.update({
            where: { id: task.id },
            data: { status: newStatus },
        });

        res.json(updatedTask);
    } catch (error) {
        res.status(500).json({ error: 'Internal server error' });
    }
});

export default router;
