'use client';

import { Button, Input, Typography, Alert } from 'antd';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import { useAuth } from '@/auth/client';

const { Title, Text } = Typography;

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirect = searchParams.get('redirect') || '/apify';

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    if (!username || !password) { setError('请输入用户名和密码'); return; }
    setLoading(true);
    setError('');
    try {
      await login(username, password);
      navigate(redirect, { replace: true });
    } catch (e: any) {
      setError(e.message || '登录失败');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex justify-center items-center min-h-screen bg-[#f5f5f5]">
      <div className="w-[400px] p-10 bg-white rounded-xl shadow-[0_2px_8px_rgba(0,0,0,0.06)]">
        <Title level={3} className="text-center mb-2">登录 Apify</Title>
        <Text type="secondary" className="block text-center mb-8">登录你的账户以继续</Text>

        {error && <Alert message={error} type="error" showIcon className="mb-4" />}

        <div className="mb-4">
          <Text className="block mb-1.5">用户名或邮箱</Text>
          <Input value={username} onChange={e => setUsername(e.target.value)} placeholder="输入用户名或邮箱" onPressEnter={handleSubmit} />
        </div>
        <div className="mb-6">
          <Text className="block mb-1.5">密码</Text>
          <Input.Password value={password} onChange={e => setPassword(e.target.value)} placeholder="输入密码" onPressEnter={handleSubmit} />
        </div>

        <Button type="primary" block size="large" loading={loading} onClick={handleSubmit}>
          登录
        </Button>

        <div className="text-center mt-4">
          <Text type="secondary">还没有账户？</Text>
          <Button type="link" onClick={() => navigate('/apify/register')}>注册</Button>
        </div>
      </div>
    </div>
  );
}
