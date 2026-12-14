import request from 'supertest';
import { createApp } from '../src/app';
import { pool } from '../src/db/pool';
import { closeTestPool, ensureTestDatabase, resetDatabase } from './helpers/db';

const app = createApp({ authRateLimitMax: 100 });

beforeAll(async () => {
  await ensureTestDatabase();
});

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await closeTestPool();
});

describe('Autenticación (/auth)', () => {
  it('registra un usuario con plan free, almacena hash bcrypt y omite password_hash en la respuesta', async () => {
    const res = await request(app).post('/auth/register').send({
      nombre: 'Ana Torres',
      email: 'ana@ejemplo.cl',
      password: 'Password123!',
    });

    expect(res.status).toBe(201);
    expect(res.body.token).toEqual(expect.any(String));
    expect(res.body.user).toMatchObject({
      nombre: 'Ana Torres',
      email: 'ana@ejemplo.cl',
      plan: 'free',
    });
    expect(res.body.user.password_hash).toBeUndefined();
    expect(res.body.user.passwordHash).toBeUndefined();

    const dbRow = await pool.query<{ password_hash: string }>(
      'SELECT password_hash FROM users WHERE email = $1',
      ['ana@ejemplo.cl']
    );
    expect(dbRow.rowCount).toBe(1);
    expect(dbRow.rows[0].password_hash).toMatch(/^\$2[aby]\$10\$/);
    expect(dbRow.rows[0].password_hash).not.toBe('Password123!');

    const prefsRow = await pool.query('SELECT user_id FROM user_preferences WHERE user_id = $1', [
      res.body.user.id,
    ]);
    expect(prefsRow.rowCount).toBe(1);
  });

  it('rechaza correo duplicado con 409', async () => {
    await request(app).post('/auth/register').send({
      nombre: 'Ana Torres',
      email: 'ana@ejemplo.cl',
      password: 'Password123!',
    });

    const dup = await request(app).post('/auth/register').send({
      nombre: 'Otra Ana',
      email: 'ANA@ejemplo.cl',
      password: 'OtraPassword123!',
    });

    expect(dup.status).toBe(409);
    expect(dup.body.error).toEqual(expect.any(String));
  });

  it('rechaza contraseña corta con 400', async () => {
    const res = await request(app).post('/auth/register').send({
      nombre: 'Ana Torres',
      email: 'ana@ejemplo.cl',
      password: 'corta',
    });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/8 caracteres/);
  });

  it('inicia sesión correctamente y usa el mismo mensaje de error en credenciales inválidas', async () => {
    await request(app).post('/auth/register').send({
      nombre: 'Carlos Vega',
      email: 'carlos@ejemplo.cl',
      password: 'Password123!',
    });

    const ok = await request(app).post('/auth/login').send({
      email: 'carlos@ejemplo.cl',
      password: 'Password123!',
    });
    expect(ok.status).toBe(200);
    expect(ok.body.token).toEqual(expect.any(String));
    expect(ok.body.user.plan).toBe('free');

    const badPass = await request(app).post('/auth/login').send({
      email: 'carlos@ejemplo.cl',
      password: 'incorrecta',
    });
    const badEmail = await request(app).post('/auth/login').send({
      email: 'noexiste@ejemplo.cl',
      password: 'Password123!',
    });

    expect(badPass.status).toBe(401);
    expect(badEmail.status).toBe(401);
    expect(badPass.body.error).toBe('Email o contraseña incorrectos');
    expect(badEmail.body.error).toBe('Email o contraseña incorrectos');
  });

  it('GET /auth/me devuelve el usuario autenticado con su plan', async () => {
    const reg = await request(app).post('/auth/register').send({
      nombre: 'Sofía Díaz',
      email: 'sofia@ejemplo.cl',
      password: 'Password123!',
    });

    const meRes = await request(app)
      .get('/auth/me')
      .set('Authorization', `Bearer ${reg.body.token}`);

    expect(meRes.status).toBe(200);
    expect(meRes.body.user).toMatchObject({
      id: reg.body.user.id,
      nombre: 'Sofía Díaz',
      email: 'sofia@ejemplo.cl',
      plan: 'free',
    });
  });
});
