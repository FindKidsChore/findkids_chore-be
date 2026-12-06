from google.protobuf import descriptor as _descriptor
from google.protobuf import message as _message
from typing import ClassVar as _ClassVar, Optional as _Optional

DESCRIPTOR: _descriptor.FileDescriptor

class AnalyzeImageRequest(_message.Message):
    __slots__ = ("language", "submissionId", "imageUrl", "choreType")
    LANGUAGE_FIELD_NUMBER: _ClassVar[int]
    SUBMISSIONID_FIELD_NUMBER: _ClassVar[int]
    IMAGEURL_FIELD_NUMBER: _ClassVar[int]
    CHORETYPE_FIELD_NUMBER: _ClassVar[int]
    language: str
    submissionId: str
    imageUrl: str
    choreType: str
    def __init__(self, language: _Optional[str] = ..., submissionId: _Optional[str] = ..., imageUrl: _Optional[str] = ..., choreType: _Optional[str] = ...) -> None: ...

class AnalyzeImageResponse(_message.Message):
    __slots__ = ("isApproved", "confidence", "message", "detectedLabel", "modelVersion", "route", "feedback", "stateAnalysis", "rubricVersion", "vlmModel")
    ISAPPROVED_FIELD_NUMBER: _ClassVar[int]
    CONFIDENCE_FIELD_NUMBER: _ClassVar[int]
    MESSAGE_FIELD_NUMBER: _ClassVar[int]
    DETECTEDLABEL_FIELD_NUMBER: _ClassVar[int]
    MODELVERSION_FIELD_NUMBER: _ClassVar[int]
    ROUTE_FIELD_NUMBER: _ClassVar[int]
    FEEDBACK_FIELD_NUMBER: _ClassVar[int]
    STATEANALYSIS_FIELD_NUMBER: _ClassVar[int]
    RUBRICVERSION_FIELD_NUMBER: _ClassVar[int]
    VLMMODEL_FIELD_NUMBER: _ClassVar[int]
    isApproved: bool
    confidence: float
    message: str
    detectedLabel: str
    modelVersion: str
    route: str
    feedback: str
    stateAnalysis: str
    rubricVersion: str
    vlmModel: str
    def __init__(self, isApproved: _Optional[bool] = ..., confidence: _Optional[float] = ..., message: _Optional[str] = ..., detectedLabel: _Optional[str] = ..., modelVersion: _Optional[str] = ..., route: _Optional[str] = ..., feedback: _Optional[str] = ..., stateAnalysis: _Optional[str] = ..., rubricVersion: _Optional[str] = ..., vlmModel: _Optional[str] = ...) -> None: ...

class GenerateFamilyRecapRequest(_message.Message):
    __slots__ = ("familyId", "completedChoresCount", "totalStarsEarned")
    FAMILYID_FIELD_NUMBER: _ClassVar[int]
    COMPLETEDCHORESCOUNT_FIELD_NUMBER: _ClassVar[int]
    TOTALSTARSEARNED_FIELD_NUMBER: _ClassVar[int]
    familyId: str
    completedChoresCount: int
    totalStarsEarned: int
    def __init__(self, familyId: _Optional[str] = ..., completedChoresCount: _Optional[int] = ..., totalStarsEarned: _Optional[int] = ...) -> None: ...

class GenerateFamilyRecapResponse(_message.Message):
    __slots__ = ("recapMessage",)
    RECAPMESSAGE_FIELD_NUMBER: _ClassVar[int]
    recapMessage: str
    def __init__(self, recapMessage: _Optional[str] = ...) -> None: ...

class DetectPromiseIntentRequest(_message.Message):
    __slots__ = ("content",)
    CONTENT_FIELD_NUMBER: _ClassVar[int]
    content: str
    def __init__(self, content: _Optional[str] = ...) -> None: ...

class DetectPromiseIntentResponse(_message.Message):
    __slots__ = ("isPromise", "reward", "targetStars")
    ISPROMISE_FIELD_NUMBER: _ClassVar[int]
    REWARD_FIELD_NUMBER: _ClassVar[int]
    TARGETSTARS_FIELD_NUMBER: _ClassVar[int]
    isPromise: bool
    reward: str
    targetStars: int
    def __init__(self, isPromise: _Optional[bool] = ..., reward: _Optional[str] = ..., targetStars: _Optional[int] = ...) -> None: ...

class HealthCheckRequest(_message.Message):
    __slots__ = ()
    def __init__(self) -> None: ...

class HealthCheckResponse(_message.Message):
    __slots__ = ("healthy", "modelVersion")
    HEALTHY_FIELD_NUMBER: _ClassVar[int]
    MODELVERSION_FIELD_NUMBER: _ClassVar[int]
    healthy: bool
    modelVersion: str
    def __init__(self, healthy: _Optional[bool] = ..., modelVersion: _Optional[str] = ...) -> None: ...

class GenerateInsightsRequest(_message.Message):
    __slots__ = ("data",)
    DATA_FIELD_NUMBER: _ClassVar[int]
    data: str
    def __init__(self, data: _Optional[str] = ...) -> None: ...

class GenerateInsightsResponse(_message.Message):
    __slots__ = ("insightsJson",)
    INSIGHTSJSON_FIELD_NUMBER: _ClassVar[int]
    insightsJson: str
    def __init__(self, insightsJson: _Optional[str] = ...) -> None: ...
