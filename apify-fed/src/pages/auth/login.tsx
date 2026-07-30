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
    <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '100vh', background: '#f5f5f5' }}>
      <div style={{ width: 400, padding: 40, background: '#fff', borderRadius: 12, boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
        <Title level={3} style={{ textAlign: 'center', marginBottom: 8 }}>登录 Apify</Title>
        <Text type="secondary" style={{ display: 'block', textAlign: 'center', marginBottom: 32 }}>登录你的账户以继续</Text>

        {error && <Alert message={error} type="error" showIcon style={{ marginBottom: 16 }} />}

        <div style={{ marginBottom: 16 }}>
          <Text style={{ display: 'block', marginBottom: 6 }}>用户名或邮箱</Text>
          <Input value={username} onChange={e => setUsername(e.target.value)} placeholder="输入用户名或邮箱" onPressEnter={handleSubmit} />
        </div>
        <div style={{ marginBottom: 24 }}>
          <Text style={{ display: 'block', marginBottom: 6 }}>密码</Text>
          <Input.Password value={password} onChange={e => setPassword(e.target.value)} placeholder="输入密码" onPressEnter={handleSubmit} />
        </div>

        <Button type="primary" block size="large" loading={loading} onClick={handleSubmit}>
          登录
        </Button>

        <div style={{ textAlign: 'center', marginTop: 16 }}>
          <Text type="secondary">还没有账户？</Text>
          <Button type="link" onClick={() => navigate('/apify/register')}>注册</Button>
        </div>
      </div>
    </div>
  );
}
