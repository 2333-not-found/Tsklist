import Typography from '@mui/material/Typography';

export function EmptyValue() {
  return (
    <Typography component="span" variant="body2" sx={{ color: 'text.disabled' }}>
      未填写
    </Typography>
  );
}
