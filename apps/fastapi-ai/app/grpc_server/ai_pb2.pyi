from google.protobuf import descriptor as _descriptor
from google.protobuf import message as _message
from typing import ClassVar as _ClassVar, Optional as _Optional

DESCRIPTOR: _descriptor.FileDescriptor

class AnalyzeImageRequest(_message.Message):
    __slots__ = ("imageUrl", "choreType")
    IMAGEURL_FIELD_NUMBER: _ClassVar[int]
    CHORETYPE_FIELD_NUMBER: _ClassVar[int]
    imageUrl: str
    choreType: str
    def __init__(self, imageUrl: _Optional[str] = ..., choreType: _Optional[str] = ...) -> None: ...

class AnalyzeImageResponse(_message.Message):
    __slots__ = ("isApproved", "confidence", "message")
    ISAPPROVED_FIELD_NUMBER: _ClassVar[int]
    CONFIDENCE_FIELD_NUMBER: _ClassVar[int]
    MESSAGE_FIELD_NUMBER: _ClassVar[int]
    isApproved: bool
    confidence: float
    message: str
    def __init__(self, isApproved: _Optional[bool] = ..., confidence: _Optional[float] = ..., message: _Optional[str] = ...) -> None: ...
