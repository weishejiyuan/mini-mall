// 共享事务配置：所有业务服务统一等待与超时上限，避免各处重复定义漂移
export const TX_OPTIONS = { maxWait: 15000, timeout: 20000 };
