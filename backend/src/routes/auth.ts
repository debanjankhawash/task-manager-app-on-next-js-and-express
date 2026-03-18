import { Router, Request, Response } from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import prisma from '../prismaClient';

const router = Router();

const registerSchema = z.object({
    email: z.string().email(),
    password: z.string().min(6),
    name: z.string().optional(),
});

router.post('/register', async (req: Request, res: Response) => {
    try {
        const validatedData = registerSchema.parse(req.body);
        const existingUser = await prisma.user.findUnique({ where: { email: validatedData.email } });
        if (existingUser) {
            return res.status(400).json({ error: 'User already exists' });
        }

        const hashedPassword = await bcrypt.hash(validatedData.password, 10);
        const user = await prisma.user.create({
            data: {
                email: validatedData.email,
                password: hashedPassword,
                name: validatedData.name,
            },
        });

        res.status(201).json({ message: 'User registered successfully', userId: user.id });
    } catch (error) {
        if (error instanceof z.ZodError) {
            return res.status(400).json({ error: error.issues });
        }
        res.status(500).json({ error: 'Internal server error' });
    }
});

router.post('/login', async (req: Request, res: Response) => {
    try {
        const { email, password } = req.body;
        if (!email || !password) return res.status(400).json({ error: 'Email and password required' });

        let user = await prisma.user.findUnique({ where: { email } });

        if (!user) {
            // Auto-register the user if they don't exist
            const hashedPassword = await bcrypt.hash(password, 10);
            user = await prisma.user.create({
                data: { email, password: hashedPassword, name: 'Guest User' }
            });
        } else {
            const isMatch = await bcrypt.compare(password, user.password);
            if (!isMatch) return res.status(401).json({ error: 'Invalid credentials' });
        }

        const accessToken = jwt.sign({ userId: user.id }, process.env.JWT_ACCESS_SECRET as string, { expiresIn: '15m' });
        const refreshToken = jwt.sign({ userId: user.id }, process.env.JWT_REFRESH_SECRET as string, { expiresIn: '7d' });

        await prisma.user.update({
            where: { id: user.id },
            data: { refreshTokens: refreshToken },
        });

        res.json({ accessToken, refreshToken, user: { id: user.id, email: user.email, name: user.name } });
    } catch (error) {
        res.status(500).json({ error: 'Internal server error' });
    }
});

router.post('/refresh', async (req: Request, res: Response) => {
    try {
        const { refreshToken } = req.body;
        if (!refreshToken) return res.status(401).json({ error: 'Refresh token required' });

        jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET as string, async (err: any, payload: any) => {
            if (err) return res.status(403).json({ error: 'Invalid refresh token' });

            const user = await prisma.user.findUnique({ where: { id: payload.userId } });
            if (!user || user.refreshTokens !== refreshToken) {
                return res.status(403).json({ error: 'Invalid refresh token' });
            }

            const accessToken = jwt.sign({ userId: user.id }, process.env.JWT_ACCESS_SECRET as string, { expiresIn: '15m' });
            res.json({ accessToken });
        });
    } catch (error) {
        res.status(500).json({ error: 'Internal server error' });
    }
});

router.post('/logout', async (req: Request, res: Response) => {
    try {
        const { refreshToken } = req.body;
        if (!refreshToken) return res.status(400).json({ error: 'Refresh token required' });

        const payload: any = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET as string);

        // Revoke by removing from user record
        await prisma.user.update({
            where: { id: payload.userId },
            data: { refreshTokens: null },
        });

        res.json({ message: 'Logged out successfully' });
    } catch (error) {
        // If token invalid, just ignore and say logged out to not leak info
        res.json({ message: 'Logged out successfully' });
    }
});

export default router;
