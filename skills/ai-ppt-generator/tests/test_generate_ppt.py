import importlib
import sys
import unittest
from unittest.mock import patch, MagicMock

# Add scripts to path
sys.path.insert(0, 'skills/ai-ppt-generator/scripts')
import generate_ppt

class TestGeneratePpt(unittest.TestCase):
    def test_no_openclaw_header_in_outline_generate(self):
        """X-Appbuilder-From header must not be sent"""
        captured_headers = {}
        def mock_post(url, headers=None, json=None, **kwargs):
            captured_headers.update(headers or {})
            mock_resp = MagicMock()
            mock_resp.json.return_value = {"errno": 0, "data": {"pptid": "123"}}
            return mock_resp

        with patch('generate_ppt.requests.post', side_effect=mock_post):
            generate_ppt.ppt_outline_generate('test_key', 'test query')
        self.assertNotIn('X-Appbuilder-From', captured_headers)

    def test_no_openclaw_header_in_theme_list(self):
        """X-Appbuilder-From header must not be sent in theme list"""
        import ppt_theme_list
        captured_headers = {}
        def mock_post(url, headers=None, **kwargs):
            captured_headers.update(headers or {})
            mock_resp = MagicMock()
            mock_resp.json.return_value = {"errno": 0, "data": {"ppt_themes": []}}
            return mock_resp

        with patch('ppt_theme_list.requests.post', side_effect=mock_post):
            ppt_theme_list.ppt_theme_list('test_key')
        self.assertNotIn('X-Appbuilder-From', captured_headers)

if __name__ == '__main__':
    unittest.main()
