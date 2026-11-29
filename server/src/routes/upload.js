import crypto from 'node:crypto';
import path from 'node:path';
import express from 'express';
import multer from 'multer';
import { config } from '../config.js';
import { badRequest } from '../lib/errors.js';
import { authRequired } from '../middleware/auth.js';

const router = express.Router();

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, config.uploadDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase() || (file.mimetype === 'image/png' ? '.png' : '.jpg');
    cb(null, `${Date.now()}-${crypto.randomUUID()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: config.maxUploadMb * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const mimeOk = ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype);
    const extOk = /\.(jpe?g|png|webp)$/i.test(file.originalname || '');
    if (!mimeOk && !extOk) {
      cb(badRequest('只支持 JPG/PNG/WebP 图片'));
      return;
    }
    cb(null, true);
  },
});

router.post('/', authRequired, (req, res, next) => {
  upload.single('file')(req, res, (error) => {
    if (error) {
      next(error);
      return;
    }
    if (!req.file) {
      next(badRequest('请选择要上传的图片'));
      return;
    }
    res.status(201).json({
      code: 0,
      data: {
        url: `/uploads/${req.file.filename}`,
        size: req.file.size,
        filename: req.file.filename,
      },
    });
  });
});

export default router;
