'use client';

import { Button, Input, Typography, Alert } from 'antd';
import { useState } from 'react';
import { useNavigate } from 'react-router';

import { useAuth } from '@/auth/client';

const { Title, Text } = Typography;

export default function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();

  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    if (!username || !email || !password) { setError('请填写所有字段'); return; }
    if (password.length < 6) { setError('密码长度不能少于 6 位'); return; }
    setLoading(true);
    setError('');
    try {
      await register(username, email, password);
      navigate('/apify', { replace: true });
    } catch (e: any) {
      setError(e.message || '注册失败');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '100vh', background: '#f5f5f5' }}>
      <div style={{ width: 400, padding: 40, background: '#fff', borderRadius: 12, boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
        <Title level={3} style={{ textAlign: 'center', marginBottom: 8 }}>注册 Apify</Title>
        <Text type="secondary" style={{ display: 'block', textAlign: 'center', marginBottom: 32 }}>创建一个新账户</Text>

        {error && <Alert message={error} type="error" showIcon style={{ marginBottom: 16 }} />}

        <div style={{ marginBottom: 16 }}>
          <Text style={{ display: 'block', marginBottom: 6 }}>用户名</Text>
          <Input value={username} onChange={e => setUsername(e.target.value)} placeholder="3-32 位字母数字下划线" />
        </div>
        <div style={{ marginBottom: 16 }}>
          <Text style={{ display: 'block', marginBottom: 6 }}>邮箱</Text>
          <Input value={email} onChange={e => setEmail(e.target.value)} placeholder="输入邮箱地址" />
        </div>
        <div style={{ marginBottom: 24 }}>
          <Text style={{ display: 'block', marginBottom: 6 }}>密码</Text>
          <Input.Password value={password} onChange={e => setPassword(e.target.value)} placeholder="至少 6 位密码" onPressEnter={handleSubmit} />
        </div>

        <Button type="primary" block size="large" loading={loading} onClick={handleSubmit}>
          注册
        </Button>

        <div style={{ textAlign: 'center', marginTop: 16 }}>
          <Text type="secondary">已有账户？</Text>
          <Button type="link" onClick={() => navigate('/apify/login')}>登录</Button>
        </div>
      </div>
    </div>
  );
}
