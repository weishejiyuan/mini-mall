import { existsSync } from 'node:fs';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { hashPassword } from '../lib/auth/password.ts';
import { DEFAULT_RECEIVER } from '../lib/constants.ts';

if (existsSync(path.resolve('.env'))) {
  process.loadEnvFile(path.resolve('.env'));
}

const prisma = new PrismaClient();

const categories = ['数码配件', '生活日用', '图书文创'] as const;

type SeedProduct = {
  id: number;
  name: string;
  slug: string;
  description: string;
  priceCents: number;
  initialStock: number;
  isActive: boolean;
  categoryName: (typeof categories)[number];
};

const products: SeedProduct[] = [
  {
    id: 1,
    name: '无线蓝牙耳机',
    slug: 'wireless-earbuds',
    description: '半入耳式设计佩戴轻盈，蓝牙稳定连接，支持触控切歌与通话降噪，充电仓可多次补电，通勤与运动都合适。',
    priceCents: 19900,
    initialStock: 50,
    isActive: true,
    categoryName: '数码配件',
  },
  {
    id: 2,
    name: '机械键盘 87 键',
    slug: 'mechanical-keyboard-87',
    description: '紧凑 87 键布局释放桌面空间，暖橘与奶白撞色键帽，手感清脆回弹利落，支持全键无冲，办公游戏皆宜。',
    priceCents: 29900,
    initialStock: 30,
    isActive: true,
    categoryName: '数码配件',
  },
  {
    id: 3,
    name: '65W 快充充电器',
    slug: 'charger-65w',
    description: '氮化镓小巧机身，双口同时输出最高 65W，兼容主流手机、平板与轻薄本快充协议，出差只带一个就够。',
    priceCents: 8900,
    initialStock: 100,
    isActive: true,
    categoryName: '数码配件',
  },
  {
    id: 4,
    name: 'Type-C 编织数据线 1.5m',
    slug: 'usb-c-cable-1-5m',
    description: '高密度尼龙编织线身耐磨防缠绕，1.5 米长度桌面床头的距离刚刚好，接头加固设计经久耐用。',
    priceCents: 1990,
    initialStock: 2,
    isActive: true,
    categoryName: '数码配件',
  },
  {
    id: 5,
    name: '北欧陶瓷马克杯',
    slug: 'ceramic-mug',
    description: '温润哑光釉面搭配暖橘手绘色块，握感圆润厚实，容量约 350ml，清晨咖啡或午后热茶都能增添好心情。',
    priceCents: 3990,
    initialStock: 40,
    isActive: true,
    categoryName: '生活日用',
  },
  {
    id: 6,
    name: '大容量保温杯 500ml',
    slug: 'thermos-bottle-500ml',
    description: '双层不锈钢真空锁温，500ml 日常容量轻松放进通勤包侧袋，旋盖密封防漏，冷饮热饮都能长久保持温度。',
    priceCents: 6900,
    initialStock: 25,
    isActive: true,
    categoryName: '生活日用',
  },
  {
    id: 7,
    name: '柔软亲肤毛巾两条装',
    slug: 'soft-towels-2pack',
    description: '精选长绒棉材质蓬松吸水，触感柔软不刺激皮肤，浅杏与暖橘双色搭配，两条装方便家用替换。',
    priceCents: 2990,
    initialStock: 80,
    isActive: true,
    categoryName: '生活日用',
  },
  {
    id: 8,
    name: '简约桌面收纳盒',
    slug: 'desk-organizer-box',
    description: '分区格设计让文具、便签与小杂物各归其位，奶油白配浅木色边框简洁耐看，轻松还你整洁桌面。',
    priceCents: 1500,
    initialStock: 0,
    isActive: true,
    categoryName: '生活日用',
  },
  {
    id: 9,
    name: '《JavaScript 入门与实践》',
    slug: 'javascript-book',
    description: '从零基础语法讲到 DOM、异步与小型实战项目，示例循序渐进、讲解通俗直白，适合自学编程的第一本参考书。',
    priceCents: 5900,
    initialStock: 20,
    isActive: true,
    categoryName: '图书文创',
  },
  {
    id: 10,
    name: '精装硬壳笔记本 A5',
    slug: 'hardcover-notebook-a5',
    description: 'A5 便携尺寸内页采用米黄道林纸，书写顺滑不透墨，平摊装订方便记录灵感，封面烫金细线点缀文艺气息。',
    priceCents: 2490,
    initialStock: 60,
    isActive: true,
    categoryName: '图书文创',
  },
  {
    id: 11,
    name: '国风金属书签礼盒',
    slug: 'metal-bookmark-gift',
    description: '镂空金属工艺勾勒东方纹样，搭配暖橘流苏坠饰，礼盒包装精致大方，读书标记与馈赠友人都相宜。',
    priceCents: 3500,
    initialStock: 15,
    isActive: true,
    categoryName: '图书文创',
  },
  {
    id: 12,
    name: '极简帆布袋',
    slug: 'canvas-tote-bag',
    description: '加厚棉麻帆布承重扎实，内侧暗袋可放手机钥匙，素色极简剪裁搭配日常穿搭毫不费力。',
    priceCents: 1990,
    initialStock: 10,
    isActive: false,
    categoryName: '图书文创',
  },
];

async function main() {
  const categoryMap = new Map<string, number>();
  for (const name of categories) {
    const category = await prisma.category.upsert({
      where: { name },
      update: {},
      create: { name },
    });
    categoryMap.set(name, category.id);
  }

  await prisma.user.upsert({
    where: { username: 'admin' },
    update: { role: 'ADMIN' },
    create: {
      username: 'admin',
      passwordHash: await hashPassword('admin123'),
      role: 'ADMIN',
    },
  });

  const buyer = await prisma.user.upsert({
    where: { username: 'buyer' },
    update: { role: 'CUSTOMER' },
    create: {
      username: 'buyer',
      passwordHash: await hashPassword('123456'),
      role: 'CUSTOMER',
    },
  });

  for (const item of products) {
    const categoryId = categoryMap.get(item.categoryName)!;
    const imageUrl = `/images/${item.slug}.svg`;
    await prisma.product.upsert({
      where: { id: item.id },
      update: {
        name: item.name,
        description: item.description,
        priceCents: item.priceCents,
        imageUrl,
        isActive: item.isActive,
        categoryId,
      },
      create: {
        id: item.id,
        name: item.name,
        description: item.description,
        priceCents: item.priceCents,
        stock: item.initialStock,
        imageUrl,
        isActive: item.isActive,
        categoryId,
      },
    });
  }

  const earbud = products[0];
  const mug = products[4];

  await prisma.$transaction(async (tx) => {
    const existingOrder = await tx.order.findFirst({
      where: { userId: buyer.id },
    });
    if (existingOrder) {
      return;
    }

    const now = new Date();
    await tx.order.create({
      data: {
        userId: buyer.id,
        status: 'PAID',
        totalCents: earbud.priceCents * 1 + mug.priceCents * 2,
        ...DEFAULT_RECEIVER,
        createdAt: now,
        paidAt: now,
        items: {
          create: [
            {
              productId: earbud.id,
              productName: earbud.name,
              priceCents: earbud.priceCents,
              quantity: 1,
            },
            {
              productId: mug.id,
              productName: mug.name,
              priceCents: mug.priceCents,
              quantity: 2,
            },
          ],
        },
      },
    });

    await tx.product.update({
      where: { id: earbud.id },
      data: { stock: { decrement: 1 } },
    });
    await tx.product.update({
      where: { id: mug.id },
      data: { stock: { decrement: 2 } },
    });
  });

  console.log('Seed 完成：2 个账号、3 个分类、12 件商品、1 笔演示订单已就绪（幂等）。');
}

main()
  .catch((error) => {
    console.error('Seed 执行失败：', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
